import { chmodSync, existsSync, mkdirSync, renameSync } from 'node:fs'
import { basename, join } from 'node:path'
// Electron's Node ships node:sqlite, so storage needs no native module rebuild.
import { DatabaseSync } from 'node:sqlite'
import { recoverInterrupted } from './history'
import { storageErrors } from './errors'
import { errorMessage } from '@shared/lib/error-message'
import { log } from '@main/app/log'

const migrations = [
  `CREATE TABLE history (
    id TEXT PRIMARY KEY, started_at INTEGER NOT NULL, state TEXT NOT NULL,
    failed_step TEXT, error TEXT, audio_path TEXT, raw_text TEXT, final_text TEXT,
    cleanup_error TEXT, bundle_id TEXT, app_name TEXT, window_title TEXT, project TEXT
  ); CREATE INDEX history_started_at ON history(started_at);`,
  `CREATE TABLE usage (
    id INTEGER PRIMARY KEY, session_id TEXT, kind TEXT NOT NULL, created_at TEXT NOT NULL,
    provider TEXT NOT NULL, model TEXT NOT NULL, text TEXT NOT NULL, elapsed_ms REAL, audio_seconds REAL,
    input_tokens INTEGER, output_tokens INTEGER, cost_usd REAL, words INTEGER
  ); CREATE INDEX usage_session_id ON usage(session_id);`,
  // A deleted dictation leaves its target here, so Analytics keeps counting its app and project.
  `ALTER TABLE usage ADD COLUMN bundle_id TEXT;
  ALTER TABLE usage ADD COLUMN app_name TEXT;
  ALTER TABLE usage ADD COLUMN project TEXT;`,
]

function initialize(path: string): DatabaseSync {
  const db = new DatabaseSync(path)

  try {
    db.exec('PRAGMA journal_mode = WAL')
    if (path !== ':memory:') chmodSync(path, 0o600)

    const version = db.prepare('PRAGMA user_version').get()?.user_version

    if (typeof version !== 'number') throw storageErrors.noVersion()
    if (version > migrations.length) throw storageErrors.newerVersion()

    const problems = db.prepare('PRAGMA quick_check').all()

    if (problems.length !== 1 || problems[0]?.quick_check !== 'ok') throw storageErrors.damaged()

    for (let index = version; index < migrations.length; index++) {
      db.exec('BEGIN')

      try {
        db.exec(migrations[index] ?? '')
        db.exec(`PRAGMA user_version = ${index + 1}`)
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    }

    recoverInterrupted(db)

    return db
  } catch (error) {
    db.close()
    throw error
  }
}

/** Copies the dictations out of a moved-aside file, so a damaged usage table does not empty the history. */
function carryHistory(db: DatabaseSync, from: string): boolean {
  try {
    db.prepare('ATTACH DATABASE ? AS damaged').run(from)
    db.exec('BEGIN')

    try {
      db.exec('INSERT INTO history SELECT * FROM damaged.history')
      recoverInterrupted(db)
      db.exec('COMMIT')

      return true
    } catch {
      db.exec('ROLLBACK')

      return false
    } finally {
      db.exec('DETACH DATABASE damaged')
    }
  } catch {
    return false
  }
}

function corrupt(error: unknown): boolean {
  if (!(error instanceof Error)) return false

  return (
    ('code' in error && (error.code === 'SQLITE_CORRUPT' || error.code === 'SQLITE_NOTADB')) ||
    ('errcode' in error &&
      typeof error.errcode === 'number' &&
      [11, 26].includes(error.errcode & 255))
  )
}

export type OpenDatabase = { db: DatabaseSync; warning: string | null }

export function openDatabase(directory: string): OpenDatabase {
  const path = join(directory, 'openyap.db')

  try {
    mkdirSync(directory, { recursive: true })

    try {
      return { db: initialize(path), warning: null }
    } catch (error) {
      if (!corrupt(error)) throw error

      const backup = join(directory, `openyap.invalid-${Date.now()}-${crypto.randomUUID()}.db`)

      for (const suffix of ['', '-wal', '-shm'])
        if (existsSync(`${path}${suffix}`)) renameSync(`${path}${suffix}`, `${backup}${suffix}`)

      const db = initialize(path)
      const kept = carryHistory(db, backup)

      log.warn('Damaged history database set aside', {
        backup: basename(backup),
        keptDictations: kept,
      })

      return {
        db,
        warning: kept
          ? `The usage records in the history file were damaged. OpenYap kept your dictations, kept the old file as ${basename(backup)} and started new usage records.`
          : `The history file was damaged. OpenYap kept it as ${basename(backup)} and started a new one.`,
      }
    }
  } catch (error) {
    log.error('Opening history database failed; using memory', error)

    const reason = errorMessage(error)

    return {
      db: initialize(':memory:'),
      warning: `OpenYap could not open the history file, so new dictations stay here only until you quit. ${reason}`,
    }
  }
}
