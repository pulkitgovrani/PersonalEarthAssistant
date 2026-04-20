import './loadEnv.js'
import cors from 'cors'
import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { requireAuth } from './auth.js'
import { openDb } from './db.js'
import {
  onboardingSchema,
  parseOnboarding,
  mergeOnboarding,
} from './onboarding.js'
import { computeEarthScore, scoreRubricMarkdown } from './score.js'
import {
  recordActivityDay,
  recordScoreSnapshot,
  deleteUserStats,
} from './persistence.js'
import {
  getStatsForUser,
  insertWin,
  recentWinsForPrompt,
  upsertWeeklyGoal,
} from './gamify.js'
import {
  llmConfigured,
  runChatTurn,
  streamChatTurn,
  useGroqProvider,
} from './chatProvider.js'

const PORT = Number(process.env.PORT ?? 3001)
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? 'http://localhost:5173'
const STATIC_DIR = process.env.STATIC_DIR
  ? path.isAbsolute(process.env.STATIC_DIR)
    ? process.env.STATIC_DIR
    : path.join(process.cwd(), process.env.STATIC_DIR)
  : undefined

const db = openDb()

const app = express()
const corsOrigins =
  process.env.CLIENT_ORIGIN?.split(',').map((s) => s.trim()).filter(Boolean) ??
  [CLIENT_ORIGIN]

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true)
      if (corsOrigins.includes(origin)) return cb(null, true)
      if (/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) return cb(null, true)
      if (/^http:\/\/localhost:\d+$/.test(origin)) return cb(null, true)
      cb(null, false)
    },
    credentials: true,
  }),
)
app.use(express.json({ limit: '1mb' }))

app.get('/health', (_req, res) => {
  const llm = llmConfigured()
  res.json({
    ok: true,
    llm: llm.ok ? (useGroqProvider() ? 'groq' : 'gemini') : 'misconfigured',
  })
})

app.get('/api/me', requireAuth, (req, res) => {
  const sub = req.user!.sub
  const row = db
    .prepare(
      'SELECT sub, email, onboarding_json, earth_score, created_at, updated_at FROM profiles WHERE sub = ?',
    )
    .get(sub) as
    | {
        sub: string
        email: string | null
        onboarding_json: string | null
        earth_score: number | null
        created_at: string
        updated_at: string
      }
    | undefined

  if (!row) {
    return res.json({
      sub,
      email: req.user!.email ?? null,
      needsOnboarding: true,
      onboarding: null,
      earthScore: null,
    })
  }

  const onboarding = parseOnboarding(row.onboarding_json)
  return res.json({
    sub: row.sub,
    email: row.email,
    needsOnboarding: !onboarding,
    onboarding,
    earthScore: row.earth_score,
  })
})

app.put('/api/profile/onboarding', requireAuth, (req, res) => {
  const sub = req.user!.sub
  const email = req.user!.email ?? null
  const parsed = onboardingSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() })
  }
  const onboarding = parsed.data
  const score = computeEarthScore(onboarding).total
  const now = new Date().toISOString()

  db.prepare(
    `INSERT INTO profiles (sub, email, onboarding_json, earth_score, created_at, updated_at)
     VALUES (@sub, @email, @onboarding_json, @earth_score, @created_at, @updated_at)
     ON CONFLICT(sub) DO UPDATE SET
       email = excluded.email,
       onboarding_json = excluded.onboarding_json,
       earth_score = excluded.earth_score,
       updated_at = excluded.updated_at`,
  ).run({
    sub,
    email,
    onboarding_json: JSON.stringify(onboarding),
    earth_score: score,
    created_at: now,
    updated_at: now,
  })

  const breakdown = computeEarthScore(onboarding)
  recordScoreSnapshot(db, sub, breakdown)
  recordActivityDay(db, sub, now)

  return res.json({ onboarding, earthScore: score })
})

app.get('/api/dashboard', requireAuth, (req, res) => {
  const sub = req.user!.sub
  const row = db
    .prepare(
      'SELECT onboarding_json, earth_score FROM profiles WHERE sub = ?',
    )
    .get(sub) as { onboarding_json: string | null; earth_score: number | null } | undefined

  if (!row?.onboarding_json) {
    return res.status(400).json({ error: 'Complete onboarding first' })
  }
  const onboarding = parseOnboarding(row.onboarding_json)
  if (!onboarding) {
    return res.status(400).json({ error: 'Invalid stored onboarding' })
  }
  const breakdown = computeEarthScore(onboarding)
  return res.json({
    earthScore: row.earth_score ?? breakdown.total,
    breakdown,
    rubric: scoreRubricMarkdown(),
    onboarding,
  })
})

app.get('/api/stats', requireAuth, (req, res) => {
  const sub = req.user!.sub
  const stats = getStatsForUser(db, sub)
  res.json(stats)
})

app.get('/api/chat/history', requireAuth, (req, res) => {
  const sub = req.user!.sub
  const limit = Math.min(Number(req.query.limit ?? 40), 80)
  const rows = db
    .prepare(
      'SELECT role, content, created_at FROM messages WHERE sub = ? ORDER BY id DESC LIMIT ?',
    )
    .all(sub, limit) as { role: string; content: string; created_at: string }[]

  res.json({ messages: rows.reverse() })
})

app.delete('/api/chat/history', requireAuth, (req, res) => {
  const sub = req.user!.sub
  const r = db.prepare('DELETE FROM messages WHERE sub = ?').run(sub)
  res.json({ ok: true, deleted: r.changes })
})

app.post('/api/chat', requireAuth, async (req, res) => {
  const sub = req.user!.sub
  const message =
    typeof req.body?.message === 'string' ? req.body.message.trim() : ''
  if (!message) {
    return res.status(400).json({ error: 'message is required' })
  }
  const llm = llmConfigured()
  if (!llm.ok) {
    return res.status(500).json({ error: llm.error })
  }

  const profileRow = db
    .prepare('SELECT onboarding_json FROM profiles WHERE sub = ?')
    .get(sub) as { onboarding_json: string | null } | undefined

  const onboarding = parseOnboarding(profileRow?.onboarding_json ?? null)

  const recent = db
    .prepare(
      'SELECT role, content FROM messages WHERE sub = ? ORDER BY id DESC LIMIT 12',
    )
    .all(sub) as { role: string; content: string }[]

  const recentLines = recent
    .reverse()
    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
    .join('\n')

  const now = new Date().toISOString()
  db.prepare(
    'INSERT INTO messages (sub, role, content, created_at) VALUES (?, ?, ?, ?)',
  ).run(sub, 'user', message, now)
  recordActivityDay(db, sub, now)

  const stats = getStatsForUser(db, sub)

  try {
    const { reply, onboardingPatch } = await runChatTurn({
      userMessage: message,
      onboarding,
      recentLines,
      statsContext: stats.contextForPrompt,
      winsContext: recentWinsForPrompt(db, sub),
      onWeeklyGoal: (target, note) => upsertWeeklyGoal(db, sub, target, note),
      onWin: (note) => insertWin(db, sub, note),
    })

    if (onboardingPatch && Object.keys(onboardingPatch).length > 0) {
      const merged = mergeOnboarding(onboarding, onboardingPatch as Record<string, unknown>)
      const breakdown = computeEarthScore(merged)
      const score = breakdown.total
      db.prepare(
        `INSERT INTO profiles (sub, email, onboarding_json, earth_score, created_at, updated_at)
         VALUES (@sub, @email, @onboarding_json, @earth_score, @created_at, @updated_at)
         ON CONFLICT(sub) DO UPDATE SET
           onboarding_json = excluded.onboarding_json,
           earth_score = excluded.earth_score,
           updated_at = excluded.updated_at`,
      ).run({
        sub,
        email: req.user!.email ?? null,
        onboarding_json: JSON.stringify(merged),
        earth_score: score,
        created_at: now,
        updated_at: now,
      })
      recordScoreSnapshot(db, sub, breakdown)
    }

    db.prepare(
      'INSERT INTO messages (sub, role, content, created_at) VALUES (?, ?, ?, ?)',
    ).run(sub, 'assistant', reply, new Date().toISOString())

    return res.json({ reply, onboardingUpdated: Boolean(onboardingPatch) })
  } catch (e) {
    console.error('LLM error', e)
    const errMsg = e instanceof Error ? e.message : 'Model error'
    return res.status(502).json({
      error: 'LLM request failed',
      detail: errMsg,
    })
  }
})

app.post('/api/chat/stream', requireAuth, async (req, res) => {
  const sub = req.user!.sub
  const message =
    typeof req.body?.message === 'string' ? req.body.message.trim() : ''
  if (!message) {
    return res.status(400).json({ error: 'message is required' })
  }
  const llm = llmConfigured()
  if (!llm.ok) {
    return res.status(500).json({ error: llm.error })
  }

  const profileRow = db
    .prepare('SELECT onboarding_json FROM profiles WHERE sub = ?')
    .get(sub) as { onboarding_json: string | null } | undefined

  const onboarding = parseOnboarding(profileRow?.onboarding_json ?? null)

  const recent = db
    .prepare(
      'SELECT role, content FROM messages WHERE sub = ? ORDER BY id DESC LIMIT 12',
    )
    .all(sub) as { role: string; content: string }[]

  const recentLines = recent
    .reverse()
    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
    .join('\n')

  const now = new Date().toISOString()
  db.prepare(
    'INSERT INTO messages (sub, role, content, created_at) VALUES (?, ?, ?, ?)',
  ).run(sub, 'user', message, now)
  recordActivityDay(db, sub, now)

  const stats = getStatsForUser(db, sub)

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders?.()

  let fullReply = ''
  try {
    const { onboardingPatch } = await streamChatTurn(
      {
        userMessage: message,
        onboarding,
        recentLines,
        statsContext: stats.contextForPrompt,
        winsContext: recentWinsForPrompt(db, sub),
        onWeeklyGoal: (target, note) => upsertWeeklyGoal(db, sub, target, note),
        onWin: (note) => insertWin(db, sub, note),
      },
      (chunk) => {
        fullReply += chunk
        res.write(`data: ${JSON.stringify({ text: chunk })}\n\n`)
      },
    )

    if (onboardingPatch && Object.keys(onboardingPatch).length > 0) {
      const merged = mergeOnboarding(onboarding, onboardingPatch as Record<string, unknown>)
      const breakdown = computeEarthScore(merged)
      const score = breakdown.total
      db.prepare(
        `INSERT INTO profiles (sub, email, onboarding_json, earth_score, created_at, updated_at)
         VALUES (@sub, @email, @onboarding_json, @earth_score, @created_at, @updated_at)
         ON CONFLICT(sub) DO UPDATE SET
           onboarding_json = excluded.onboarding_json,
           earth_score = excluded.earth_score,
           updated_at = excluded.updated_at`,
      ).run({
        sub,
        email: req.user!.email ?? null,
        onboarding_json: JSON.stringify(merged),
        earth_score: score,
        created_at: now,
        updated_at: now,
      })
      recordScoreSnapshot(db, sub, breakdown)
    }

    const assistantTs = new Date().toISOString()
    db.prepare(
      'INSERT INTO messages (sub, role, content, created_at) VALUES (?, ?, ?, ?)',
    ).run(sub, 'assistant', fullReply, assistantTs)

    res.write(
      `data: ${JSON.stringify({ done: true, onboardingUpdated: Boolean(onboardingPatch && Object.keys(onboardingPatch).length) })}\n\n`,
    )
    res.end()
  } catch (e) {
    console.error('LLM stream error', e)
    const errMsg = e instanceof Error ? e.message : 'Model error'
    res.write(`data: ${JSON.stringify({ error: errMsg })}\n\n`)
    res.end()
  }
})

app.delete('/api/account', requireAuth, (req, res) => {
  const sub = req.user!.sub
  db.prepare('DELETE FROM messages WHERE sub = ?').run(sub)
  deleteUserStats(db, sub)
  db.prepare('DELETE FROM profiles WHERE sub = ?').run(sub)
  res.json({ ok: true })
})

if (STATIC_DIR && fs.existsSync(STATIC_DIR)) {
  app.use(express.static(STATIC_DIR))
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/health')) {
      return next()
    }
    res.sendFile(path.join(STATIC_DIR, 'index.html'))
  })
}

app.listen(PORT, () => {
  console.log(`API listening on http://localhost:${PORT}`)
  console.log(`CORS client origin: ${CLIENT_ORIGIN}`)
  const prov = process.env.LLM_PROVIDER?.trim().toLowerCase() === 'groq' ? 'groq' : 'gemini'
  console.log(`LLM provider: ${prov}`)
  if (STATIC_DIR) console.log(`Serving static from ${STATIC_DIR}`)
})
