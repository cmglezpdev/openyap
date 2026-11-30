import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { deliveryTarget } from '@shared/delivery'
import { dictatedApp } from '@shared/history'
import type { DictatedApp } from '@shared/history'
import { sessionId } from '@shared/session'
import type { Session, SessionId } from '@shared/session'
import type { Dictation } from '@main/dictation/dictation'

const base = z.object({
  id: sessionId,
  startedAt: z.number(),
  audioPath: z.string().nullable(),
  rawText: z.string().nullable(),
  finalText: z.string().nullable(),
  error: z.string().nullable(),
  cleanupError: z.string().nullable(),
  target: deliveryTarget.nullable(),
})

const paid = { audioPath: z.string(), rawText: z.string(), finalText: z.string() }

const historyRow = z.discriminatedUnion('state', [
  base.extend({ state: z.literal('transcribing'), audioPath: z.string() }),
  base.extend({ state: z.literal('cleaning'), audioPath: z.string(), rawText: z.string() }),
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
  z.discriminatedUnion('step', [
    base.extend({
      state: z.literal('failed'),
      step: z.literal('transcribing'),
      audioPath: z.string(),
      error: z.string(),
    }),
    base.extend({
      state: z.literal('failed'),
      step: z.literal('delivering'),
      error: z.string(),
      ...paid,
    }),
  ]),
])

export type HistoryRow = z.infer<typeof historyRow>
export type History = ReturnType<typeof createHistory>

export type GeneratedText = Pick<
  Extract<HistoryRow, { state: 'recovered' }>,
  'rawText' | 'finalText' | 'cleanupError' | 'audioPath'
>

const columns = `id, started_at AS startedAt, state, failed_step AS step, error, audio_path AS audioPath,
  raw_text AS rawText, final_text AS finalText, cleanup_error AS cleanupError,
  bundle_id AS bundleId, app_name AS appName, window_title AS windowTitle, project`

function readRow(row: Record<string, unknown>): HistoryRow | null {
  const { bundleId, appName, windowTitle, project } = row

  const parsed = historyRow.safeParse({
    ...row,
    target: bundleId === null ? null : { bundleId, appName, windowTitle, project },
  })

  if (parsed.success) return parsed.data

  // Issues name the columns but never hold the dictated text.
  console.error(
    'Skipping an unreadable history row',
    parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
  )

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
  const listeners = new Set<() => void>()

  function changed(): void {
    for (const listener of [...listeners]) {
      try {
        listener()
      } catch (error) {
        console.error('History subscriber failed', error)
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
      if (session.state === 'recording' || session.state === 'cancelled') return

      const target = session.state === 'delivered' ? session.target : null

      upsert.run(
        session.id,
        session.startedAt,
        session.state,
        session.state === 'failed' ? session.step : null,
        session.state === 'failed' ? session.error : null,
        session.state === 'delivered' && session.cleanupError === null ? null : session.audioPath,
        'rawText' in session ? session.rawText : null,
        'finalText' in session ? session.finalText : null,
        'cleanupError' in session ? session.cleanupError : null,
        target?.bundleId ?? null,
        target?.appName ?? null,
        target?.windowTitle ?? null,
        target?.project ?? null,
      )

      changed()
    },
    list(limit: number): { rows: HistoryRow[]; more: boolean } {
      const stored = db
        .prepare(`SELECT ${columns} FROM history ORDER BY started_at DESC, rowid DESC LIMIT ?`)
        .all(limit + 1)

      return {
        rows: stored
          .slice(0, limit)
          .map(readRow)
          .filter((row) => row !== null),
        more: stored.length > limit,
      }
    },
    apps(): DictatedApp[] {
      return z.array(dictatedApp).parse(
        db
          .prepare(
            `SELECT bundle_id AS bundleId, app_name AS appName, MAX(started_at)
        FROM history WHERE bundle_id IS NOT NULL AND app_name IS NOT NULL GROUP BY bundle_id ORDER BY app_name`,
          )
          .all(),
      )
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
      const row = db.prepare(`SELECT ${columns} FROM history WHERE id = ?`).get(id)

      return row ? readRow(row) : null
    },
    saveTranscript(id: SessionId, rawText: string): void {
      db.prepare("UPDATE history SET raw_text = ? WHERE id = ? AND state = 'failed'").run(
        rawText,
        id,
      )

      changed()
    },
    saveFailure(id: SessionId, error: string): void {
      db.prepare("UPDATE history SET error = ? WHERE id = ? AND state = 'failed'").run(error, id)
      changed()
    },
    saveText(id: SessionId, result: GeneratedText): void {
      db.prepare(
        `UPDATE history SET state = CASE state WHEN 'failed' THEN 'recovered' ELSE state END, failed_step = NULL, error = NULL,
        raw_text = ?, final_text = ?, cleanup_error = ?, audio_path = ? WHERE id = ? AND state IN ('delivered', 'recovered', 'failed')`,
      ).run(result.rawText, result.finalText, result.cleanupError, result.audioPath, id)

      changed()
    },
    subscribe(listener: () => void): () => void {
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
        console.error('Recording dictation history failed', error)
      }
    }
  })
}
