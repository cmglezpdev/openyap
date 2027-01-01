import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { deliveryTarget } from '@shared/delivery'
import { historyFilters, settledStates } from '@shared/history'
import type { HistoryQuery } from '@shared/history'
import type { DictatedApp } from '@shared/history'
import { sessionId } from '@shared/session'
import type { Session, SessionId } from '@shared/session'
import type { Dictation } from '@main/dictation/dictation'
import { log } from '@main/app/log'

const base = z.object({
  id: sessionId,
  startedAt: z.number(),
  audioPath: z.string().nullable(),
  rawText: z.string().nullable(),
  finalText: z.string().nullable(),
  error: z.string().nullable(),
  cleanupError: z.string().nullable(),
  target: deliveryTarget.nullable(),
  costUsd: z.number().nullable(),
  audioSeconds: z.number().nullable(),
})

const paid = { rawText: z.string(), finalText: z.string() }

const historyRow = z.discriminatedUnion('state', [
  base.extend({ state: z.literal('transcribing') }),
  base.extend({ state: z.literal('cleaning'), rawText: z.string() }),
  base.extend({ state: z.literal('ready'), ...paid }),
  base.extend({ state: z.literal('delivering'), ...paid }),
  base.extend({
    state: z.literal('delivered'),
    rawText: z.string(),
    finalText: z.string(),
    target: deliveryTarget,
  }),
  // Text made from History. It was never pasted, so it has no target.
  base.extend({ state: z.literal('recovered'), rawText: z.string(), finalText: z.string() }),
  // A cancelled dictation whose audio was kept. It has no text until the user transcribes it.
  base.extend({ state: z.literal('cancelled') }),
  z.discriminatedUnion('step', [
    base.extend({
      state: z.literal('failed'),
      step: z.literal('transcribing'),
      audioPath: z.string().nullable(),
      error: z.string(),
    }),
    base.extend({
      state: z.literal('failed'),
      step: z.literal('delivering'),
      error: z.string(),
      rawText: z.string(),
      finalText: z.string(),
    }),
  ]),
])

export type HistoryRow = z.infer<typeof historyRow>
export type History = ReturnType<typeof createHistory>

export type GeneratedText = Pick<
  Extract<HistoryRow, { state: 'recovered' }>,
  'rawText' | 'finalText' | 'cleanupError'
>

const columns = `id, started_at AS startedAt, state, failed_step AS step, error, audio_path AS audioPath,
  raw_text AS rawText, final_text AS finalText, cleanup_error AS cleanupError,
  bundle_id AS bundleId, app_name AS appName, window_title AS windowTitle, project,
  (SELECT SUM(cost_usd) FROM usage WHERE session_id = history.id) AS costUsd,
  (SELECT audio_seconds FROM usage WHERE session_id = history.id AND kind = 'transcription'
    ORDER BY created_at DESC, id DESC LIMIT 1) AS audioSeconds`

function readRow(row: Record<string, unknown>): HistoryRow | null {
  const { bundleId, appName, windowTitle, project } = row

  const parsed = historyRow.safeParse({
    ...row,
    target: bundleId === null ? null : { bundleId, appName, windowTitle, project },
  })

  if (parsed.success) return parsed.data

  // Issues name the columns but never hold the dictated text.
  log.error('Skipping an unreadable history row', undefined, {
    issues: parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
  })

  return null
}

// Runs inside openDatabase, so a damaged table found here is moved aside like any other corruption.
export function recoverInterrupted(db: DatabaseSync): void {
  db.exec(`UPDATE history SET
    failed_step = CASE WHEN state IN ('transcribing', 'cleaning') THEN 'transcribing' ELSE 'delivering' END,
    error = CASE WHEN state = 'delivering'
      THEN 'OpenYap quit during the paste. Check whether the text arrived before you paste it again'
      ELSE 'OpenYap quit before this dictation finished' END,
    state = 'failed'
    WHERE state IN ('transcribing', 'cleaning', 'ready', 'delivering')`)
}

export function createHistory(db: DatabaseSync) {
  const listeners = new Set<(sessionId?: SessionId) => void>()

  db.function('history_normalize', { deterministic: true }, (value) =>
    String(value ?? '')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase(),
  )

  db.exec('CREATE TEMP TABLE IF NOT EXISTS history_pending_delete (id TEXT PRIMARY KEY)')

  const visible = 'id NOT IN (SELECT id FROM history_pending_delete)'
  const settled = `state IN (${settledStates.map((state) => `'${state}'`).join(', ')})`

  let batching = false
  let batchChanged = false

  /** Names the session whose row changed, or nothing when many rows did. */
  function changed(sessionId?: SessionId): void {
    if (batching) {
      batchChanged = true

      return
    }

    for (const listener of [...listeners]) {
      try {
        listener(sessionId)
      } catch (error) {
        log.error('History subscriber failed', error)
      }
    }
  }

  const upsert = db.prepare(`INSERT INTO history
    (id, started_at, state, failed_step, error, audio_path, raw_text, final_text, cleanup_error, bundle_id, app_name, window_title, project)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET started_at=excluded.started_at, state=excluded.state, failed_step=excluded.failed_step,
    error=excluded.error, audio_path=excluded.audio_path, raw_text=excluded.raw_text, final_text=excluded.final_text,
    cleanup_error=excluded.cleanup_error, bundle_id=excluded.bundle_id, app_name=excluded.app_name, window_title=excluded.window_title, project=excluded.project`)

  return {
    record(session: Session): void {
      if (session.state === 'recording' || session.state === 'keeping') return
      if (session.state === 'cancelled' && session.audioPath === null) return

      const target = session.state === 'delivered' ? session.target : null

      upsert.run(
        session.id,
        session.startedAt,
        session.state,
        session.state === 'failed' ? session.step : null,
        session.state === 'failed' ? session.error : null,
        session.audioPath,
        'rawText' in session ? session.rawText : null,
        'finalText' in session ? session.finalText : null,
        'cleanupError' in session ? session.cleanupError : null,
        target?.bundleId ?? null,
        target?.appName ?? null,
        target?.windowTitle ?? null,
        target?.project ?? null,
      )

      changed(session.id)
    },
    list(
      limit: number,
      query: Omit<HistoryQuery, 'limit'> = { search: '', apps: [], projects: [] },
    ) {
      const search = query.search
        ? `AND instr(history_normalize(COALESCE(final_text, raw_text, '')), history_normalize(?)) > 0`
        : ''

      const where = `${visible}
        ${search}
        AND (json_array_length(?) = 0 OR bundle_id IN (SELECT value FROM json_each(?)))
        AND (json_array_length(?) = 0 OR project IN (SELECT value FROM json_each(?)))`

      const apps = JSON.stringify(query.apps)
      const projects = JSON.stringify(query.projects)
      const params = [...(query.search ? [query.search] : []), apps, apps, projects, projects]

      const total = z
        .number()
        .parse(
          db.prepare(`SELECT COUNT(*) AS total FROM history WHERE ${where}`).get(...params)?.total,
        )

      const stored = db
        .prepare(
          `SELECT ${columns} FROM history WHERE ${where} ORDER BY started_at DESC, rowid DESC LIMIT ?`,
        )
        .all(...params, limit + 1)

      return {
        rows: stored
          .slice(0, limit)
          .map(readRow)
          .filter((row) => row !== null),
        more: stored.length > limit,
        total,
      }
    },
    latestText(): { sessionId: SessionId; finalText: string } | null {
      const row = db
        .prepare(
          `SELECT id AS sessionId, final_text AS finalText FROM history
        WHERE ${visible} AND final_text IS NOT NULL
        AND (state IN ('delivered', 'recovered') OR (state = 'failed' AND failed_step = 'delivering'))
        ORDER BY started_at DESC, rowid DESC LIMIT 1`,
        )
        .get()

      return row ? z.object({ sessionId, finalText: z.string() }).parse(row) : null
    },
    apps(): DictatedApp[] {
      return this.filters().apps.map(({ bundleId, appName }) => ({ bundleId, appName }))
    },
    filters() {
      return historyFilters.parse({
        apps: db
          .prepare(
            `SELECT bundle_id AS bundleId, (SELECT app_name FROM history h WHERE h.bundle_id = history.bundle_id
            AND h.app_name IS NOT NULL AND h.id NOT IN (SELECT id FROM history_pending_delete)
            ORDER BY h.started_at DESC, h.rowid DESC LIMIT 1) AS appName, COUNT(*) AS count
          FROM history WHERE ${visible} AND bundle_id IS NOT NULL AND app_name IS NOT NULL
          GROUP BY bundle_id ORDER BY appName, bundleId`,
          )
          .all(),
        projects: db
          .prepare(
            `SELECT project, COUNT(*) AS count FROM history
          WHERE ${visible} AND project IS NOT NULL GROUP BY project ORDER BY project`,
          )
          .all(),
      })
    },
    settled(): HistoryRow[] {
      return db
        .prepare(`SELECT ${columns} FROM history WHERE ${visible} AND ${settled}`)
        .all()
        .map(readRow)
        .filter((row) => row !== null)
    },
    settledAudio(): SessionId[] {
      return db
        .prepare(
          `SELECT id FROM history WHERE ${visible} AND ${settled} AND audio_path IS NOT NULL`,
        )
        .all()
        .map((row) => sessionId.safeParse(row.id))
        .filter((id) => id.success)
        .map((id) => id.data)
    },
    expiredAudio(cutoff: number): SessionId[] {
      return db
        .prepare(
          `SELECT id FROM history WHERE ${visible} AND ${settled} AND audio_path IS NOT NULL
          AND started_at < ?`,
        )
        .all(cutoff)
        .map((row) => sessionId.safeParse(row.id))
        .filter((id) => id.success)
        .map((id) => id.data)
    },
    hide(id: SessionId): void {
      db.prepare('INSERT INTO history_pending_delete (id) VALUES (?)').run(id)
      changed(id)
    },
    restore(id: SessionId): void {
      db.prepare('DELETE FROM history_pending_delete WHERE id = ?').run(id)
      changed(id)
    },
    delete(id: SessionId): void {
      db.prepare(`DELETE FROM history WHERE id = ? AND ${settled}`).run(id)
      db.prepare('DELETE FROM history_pending_delete WHERE id = ?').run(id)
      changed(id)
    },
    deleteAudio(id: SessionId): void {
      db.prepare(`UPDATE history SET audio_path = NULL WHERE id = ? AND ${settled}`).run(id)
      changed(id)
    },
    releasedAudio(): SessionId[] {
      return db
        .prepare(
          "SELECT id FROM history WHERE audio_path IS NULL AND state IN ('delivered', 'recovered')",
        )
        .all()
        .map((row) => sessionId.safeParse(row.id))
        .filter((id) => id.success)
        .map((id) => id.data)
    },
    get(id: SessionId): HistoryRow | null {
      const row = db.prepare(`SELECT ${columns} FROM history WHERE id = ? AND ${visible}`).get(id)

      return row ? readRow(row) : null
    },
    saveTranscript(id: SessionId, rawText: string): void {
      db.prepare(
        "UPDATE history SET raw_text = ? WHERE id = ? AND state IN ('failed', 'cancelled')",
      ).run(rawText, id)

      changed(id)
    },
    saveFailure(id: SessionId, error: string): void {
      db.prepare(
        "UPDATE history SET error = ? WHERE id = ? AND state IN ('failed', 'cancelled')",
      ).run(error, id)

      changed(id)
    },
    saveText(id: SessionId, result: GeneratedText): void {
      db.prepare(
        `UPDATE history SET state = CASE WHEN state IN ('failed', 'cancelled') THEN 'recovered' ELSE state END, failed_step = NULL, error = NULL,
        raw_text = ?, final_text = ?, cleanup_error = ? WHERE id = ? AND ${settled}`,
      ).run(result.rawText, result.finalText, result.cleanupError, id)

      changed(id)
    },
    batch(work: () => void): void {
      batching = true
      batchChanged = false

      try {
        work()
      } finally {
        batching = false
        if (batchChanged) changed()
      }
    },
    subscribe(listener: (sessionId?: SessionId) => void): () => void {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export function recordHistory(dictation: Dictation, history: History): () => void {
  let previous = dictation.getState().sessions

  return dictation.subscribe((state) => {
    const before = previous

    previous = state.sessions

    for (const session of state.sessions) {
      if (before.includes(session)) continue

      try {
        history.record(session)
      } catch (error) {
        log.error('Recording dictation history failed', error)
      }
    }
  })
}
