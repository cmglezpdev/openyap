import { chmodSync, existsSync, mkdirSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { recoverInterrupted } from './history'

const migrations = [
  `CREATE TABLE history (
    id TEXT PRIMARY KEY, started_at INTEGER NOT NULL, state TEXT NOT NULL,
    failed_step TEXT, error TEXT, audio_path TEXT, raw_text TEXT, final_text TEXT,
    cleanup_error TEXT, bundle_id TEXT, app_name TEXT, window_title TEXT, project TEXT
  ); CREATE INDEX history_started_at ON history(started_at);`,
]

function initialize(path: string): DatabaseSync {
  const db = new DatabaseSync(path)
  try {
    db.exec('PRAGMA journal_mode = WAL')
    if (path !== ':memory:') chmodSync(path, 0o600)
    const version = db.prepare('PRAGMA user_version').get()?.user_version
    if (typeof version !== 'number' || version > migrations.length) throw new Error('Unsupported database version')
    for (let index = version; index < migrations.length; index++) {
      db.exec('BEGIN')
      try {
        db.exec(migrations[index] ?? '')
        db.exec(`PRAGMA user_version = ${index + 1}`)
        db.exec('COMMIT')
      } catch (error) { db.exec('ROLLBACK'); throw error }
    }
    recoverInterrupted(db)
    return db
  } catch (error) { db.close(); throw error }
}

function corrupt(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  return ('code' in error && (error.code === 'SQLITE_CORRUPT' || error.code === 'SQLITE_NOTADB')) ||
    ('errcode' in error && typeof error.errcode === 'number' && [11, 26].includes(error.errcode & 255))
}

export function openDatabase(directory: string): DatabaseSync {
  const path = join(directory, 'openyap.db')
  try {
    mkdirSync(directory, { recursive: true })
    try { return initialize(path) } catch (error) {
      if (!corrupt(error)) throw error
      const backup = join(directory, `openyap.invalid-${Date.now()}-${crypto.randomUUID()}.db`)
      for (const suffix of ['', '-wal', '-shm']) if (existsSync(`${path}${suffix}`)) renameSync(`${path}${suffix}`, `${backup}${suffix}`)
      return initialize(path)
    }
  } catch (error) {
    console.error('Opening history database failed; using memory', error)
    return initialize(':memory:')
  }
}
