import type { openDb } from './db.js'
import { parseOnboarding, type Onboarding } from './onboarding.js'
import { computeEarthScore } from './score.js'

type AppDb = ReturnType<typeof openDb>

const BADGE_DEFS: { id: string; title: string; check: (ctx: BadgeContext) => boolean }[] = [
  {
    id: 'score_80',
    title: 'High scorer',
    check: (c) => c.total >= 80,
  },
  {
    id: 'score_90',
    title: 'Planet ally',
    check: (c) => c.total >= 90,
  },
  {
    id: 'streak_3',
    title: '3-day streak',
    check: (c) => c.streakDays >= 3,
  },
  {
    id: 'streak_7',
    title: 'Week warrior',
    check: (c) => c.streakDays >= 7,
  },
  {
    id: 'first_chat',
    title: 'First chat',
    check: (c) => c.messageCount >= 1,
  },
  {
    id: 'chat_10',
    title: 'Conversationalist',
    check: (c) => c.messageCount >= 10,
  },
]

type BadgeContext = {
  total: number
  streakDays: number
  messageCount: number
}

export function isoPrevDay(day: string): string {
  const d = new Date(`${day}T12:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

/** Count consecutive calendar days with activity, walking back from the most recent active day. */
export function computeStreakFromDays(days: string[]): number {
  if (days.length === 0) return 0
  const set = new Set(days)
  const sortedDesc = [...new Set(days)].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
  let cursor = sortedDesc[0]
  let streak = 1
  while (true) {
    const prev = isoPrevDay(cursor)
    if (set.has(prev)) {
      streak++
      cursor = prev
    } else {
      break
    }
  }
  return streak
}

export function evaluateAndGrantBadges(
  db: AppDb,
  sub: string,
  ctx: BadgeContext,
): string[] {
  const newlyEarned: string[] = []
  const insert = db.prepare(
    `INSERT OR IGNORE INTO badges (sub, badge_id, earned_at) VALUES (?, ?, ?)`,
  )
  const now = new Date().toISOString()
  for (const def of BADGE_DEFS) {
    if (!def.check(ctx)) continue
    const r = insert.run(sub, def.id, now)
    if (r.changes > 0) newlyEarned.push(def.id)
  }
  return newlyEarned
}

export type StatsPayload = {
  streakDays: number
  lastActiveDay: string | null
  scoreHistory: { created_at: string; total: number }[]
  badges: { id: string; title: string }[]
  weeklyGoal: { week_start: string; target: string; note: string | null } | null
  messageCount: number
  scoreDelta: number | null
  contextForPrompt: string
}

export function buildStatsContextPrompt(s: StatsPayload, onboarding: Onboarding | null): string {
  const lines = [
    '### Engagement stats',
    `- Active-day streak: ${s.streakDays} day(s)`,
    s.lastActiveDay ? `- Last active: ${s.lastActiveDay}` : '- Last active: (none yet)',
    `- User messages sent (all time): ${s.messageCount}`,
  ]
  if (s.scoreDelta != null) {
    lines.push(`- Latest score change vs prior snapshot: ${s.scoreDelta > 0 ? '+' : ''}${s.scoreDelta}`)
  }
  if (s.badges.length) {
    lines.push(`- Badges earned: ${s.badges.map((b) => b.title).join(', ')}`)
  }
  if (s.weeklyGoal) {
    lines.push(
      `- This week’s focus: ${s.weeklyGoal.target}${s.weeklyGoal.note ? ` (${s.weeklyGoal.note})` : ''}`,
    )
  }
  if (onboarding) {
    const b = computeEarthScore(onboarding)
    lines.push(`- Current Earth score: ${b.total}/100`)
  }
  return lines.join('\n')
}

export function getStatsForUser(db: AppDb, sub: string): StatsPayload {
  const dayRows = db
    .prepare('SELECT day FROM activity_days WHERE sub = ? ORDER BY day ASC')
    .all(sub) as { day: string }[]
  const days = dayRows.map((r) => r.day)
  const streakDays = computeStreakFromDays(days)
  const lastActiveDay = days.length ? days[days.length - 1]! : null

  const history = db
    .prepare(
      `SELECT created_at, total FROM score_snapshots WHERE sub = ? ORDER BY created_at DESC LIMIT 90`,
    )
    .all(sub) as { created_at: string; total: number }[]
  const scoreHistory = [...history].reverse()

  let scoreDelta: number | null = null
  if (history.length >= 2) {
    scoreDelta = history[0]!.total - history[1]!.total
  }

  const badgeRows = db
    .prepare('SELECT badge_id FROM badges WHERE sub = ? ORDER BY earned_at ASC')
    .all(sub) as { badge_id: string }[]
  const badgeMeta = new Map(BADGE_DEFS.map((b) => [b.id, b.title]))
  const badges = badgeRows
    .map((r) => ({ id: r.badge_id, title: badgeMeta.get(r.badge_id) ?? r.badge_id }))
    .filter((b) => b.title)

  const msgRow = db
    .prepare(`SELECT COUNT(*) as c FROM messages WHERE sub = ? AND role = 'user'`)
    .get(sub) as { c: number }

  const weekStart = currentWeekStartIso()
  const goalRow = db
    .prepare(
      'SELECT week_start, target, note FROM weekly_goals WHERE sub = ? AND week_start = ?',
    )
    .get(sub, weekStart) as
    | { week_start: string; target: string; note: string | null }
    | undefined

  const profileRow = db
    .prepare('SELECT onboarding_json, earth_score FROM profiles WHERE sub = ?')
    .get(sub) as { onboarding_json: string | null; earth_score: number | null } | undefined

  const onboardingParsed = parseOnboarding(profileRow?.onboarding_json ?? null)
  const total = onboardingParsed
    ? computeEarthScore(onboardingParsed).total
    : (profileRow?.earth_score ?? 0)

  const ctx: BadgeContext = {
    total,
    streakDays,
    messageCount: msgRow.c,
  }
  evaluateAndGrantBadges(db, sub, ctx)

  const refreshedBadges = db
    .prepare('SELECT badge_id FROM badges WHERE sub = ? ORDER BY earned_at ASC')
    .all(sub) as { badge_id: string }[]
  const badgesOut = refreshedBadges
    .map((r) => ({ id: r.badge_id, title: badgeMeta.get(r.badge_id) ?? r.badge_id }))
    .filter((b) => b.title)

  const payload: StatsPayload = {
    streakDays,
    lastActiveDay,
    scoreHistory: scoreHistory.map((h) => ({ created_at: h.created_at, total: h.total })),
    badges: badgesOut,
    weeklyGoal: goalRow
      ? { week_start: goalRow.week_start, target: goalRow.target, note: goalRow.note }
      : null,
    messageCount: msgRow.c,
    scoreDelta,
    contextForPrompt: '',
  }

  payload.contextForPrompt = buildStatsContextPrompt(payload, onboardingParsed)

  return payload
}


function currentWeekStartIso(): string {
  const now = new Date()
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const day = d.getUTCDay()
  const diff = (day + 6) % 7
  d.setUTCDate(d.getUTCDate() - diff)
  return d.toISOString().slice(0, 10)
}

export function upsertWeeklyGoal(
  db: AppDb,
  sub: string,
  target: string,
  note: string | null,
) {
  const week_start = currentWeekStartIso()
  const created_at = new Date().toISOString()
  db.prepare(
    `INSERT INTO weekly_goals (sub, week_start, target, note, created_at)
     VALUES (@sub, @week_start, @target, @note, @created_at)
     ON CONFLICT(sub, week_start) DO UPDATE SET
       target = excluded.target,
       note = excluded.note`,
  ).run({ sub, week_start, target, note, created_at })
}

export function insertWin(db: AppDb, sub: string, note: string) {
  const created_at = new Date().toISOString()
  db.prepare('INSERT INTO wins (sub, note, created_at) VALUES (?, ?, ?)').run(
    sub,
    note,
    created_at,
  )
}

export function recentWinsForPrompt(db: AppDb, sub: string, limit = 8): string {
  const rows = db
    .prepare('SELECT note FROM wins WHERE sub = ? ORDER BY id DESC LIMIT ?')
    .all(sub, limit) as { note: string }[]
  if (!rows.length) return ''
  return rows
    .map((r) => `- ${r.note}`)
    .join('\n')
}
