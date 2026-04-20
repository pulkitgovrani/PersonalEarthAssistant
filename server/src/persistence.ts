import type { openDb } from './db.js'
import type { ScoreBreakdown } from './score.js'

type AppDb = ReturnType<typeof openDb>

export function recordActivityDay(db: AppDb, sub: string, isoTime?: string) {
  const day = (isoTime ?? new Date().toISOString()).slice(0, 10)
  db.prepare(`INSERT OR IGNORE INTO activity_days (sub, day) VALUES (?, ?)`).run(sub, day)
}

export function recordScoreSnapshot(db: AppDb, sub: string, breakdown: ScoreBreakdown) {
  const created_at = new Date().toISOString()
  db.prepare(
    `INSERT INTO score_snapshots (sub, total, breakdown_json, created_at) VALUES (?, ?, ?, ?)`,
  ).run(sub, breakdown.total, JSON.stringify(breakdown), created_at)
}

export function deleteUserStats(db: AppDb, sub: string) {
  db.prepare('DELETE FROM score_snapshots WHERE sub = ?').run(sub)
  db.prepare('DELETE FROM activity_days WHERE sub = ?').run(sub)
  db.prepare('DELETE FROM badges WHERE sub = ?').run(sub)
  db.prepare('DELETE FROM weekly_goals WHERE sub = ?').run(sub)
  db.prepare('DELETE FROM wins WHERE sub = ?').run(sub)
}
