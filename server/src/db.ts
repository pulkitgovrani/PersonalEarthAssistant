import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'

const defaultPath = path.join(process.cwd(), 'data', 'app.db')

export function openDb(filePath = process.env.DATABASE_PATH ?? defaultPath) {
  const dir = path.dirname(filePath)
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  const db = new Database(filePath)
  db.pragma('journal_mode = WAL')
  db.exec(`
    CREATE TABLE IF NOT EXISTS profiles (
      sub TEXT PRIMARY KEY,
      email TEXT,
      onboarding_json TEXT,
      earth_score REAL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sub TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_messages_sub ON messages(sub, id);
    CREATE TABLE IF NOT EXISTS score_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sub TEXT NOT NULL,
      total REAL NOT NULL,
      breakdown_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_score_snapshots_sub_created
      ON score_snapshots(sub, created_at DESC);
    CREATE TABLE IF NOT EXISTS activity_days (
      sub TEXT NOT NULL,
      day TEXT NOT NULL,
      PRIMARY KEY (sub, day)
    );
    CREATE INDEX IF NOT EXISTS idx_activity_days_sub ON activity_days(sub);
    CREATE TABLE IF NOT EXISTS badges (
      sub TEXT NOT NULL,
      badge_id TEXT NOT NULL,
      earned_at TEXT NOT NULL,
      PRIMARY KEY (sub, badge_id)
    );
    CREATE TABLE IF NOT EXISTS weekly_goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sub TEXT NOT NULL,
      week_start TEXT NOT NULL,
      target TEXT NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL,
      UNIQUE (sub, week_start)
    );
    CREATE TABLE IF NOT EXISTS wins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sub TEXT NOT NULL,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_wins_sub ON wins(sub, id DESC);
  `)
  return db
}

export type ProfileRow = {
  sub: string
  email: string | null
  onboarding_json: string | null
  earth_score: number | null
  created_at: string
  updated_at: string
}
