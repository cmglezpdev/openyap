import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { newUsageRecord, usageEntry, usageRecord } from '@shared/usage'
import type { SessionId } from '@shared/session'
import type { NewUsageRecord, UsageEntry, UsageRecord } from '@shared/usage'
import { log } from '@main/app/log'

export type Usage = ReturnType<typeof createUsage>

export function createUsage(db: DatabaseSync) {
  const listeners = new Set<(sessionId?: SessionId) => void>()

  let batching = false
  let batchChanged = false

  /** Names the session whose rows changed, or nothing when many rows did. */
  function changed(sessionId?: SessionId): void {
    if (batching) {
      batchChanged = true

      return
    }

    for (const listener of [...listeners]) {
      try {
        listener(sessionId)
      } catch (error) {
        log.error('Usage subscriber failed', error)
      }
    }
  }

  const insert = db.prepare(`INSERT INTO usage
    (session_id, kind, created_at, provider, model, text, elapsed_ms, audio_seconds, input_tokens, output_tokens, cost_usd, words)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)

  return {
    record(input: NewUsageRecord): void {
      const row = newUsageRecord.parse(input)

      insert.run(
        row.sessionId,
        row.kind,
        row.createdAt,
        row.provider,
        row.model,
        row.text,
        row.elapsedMs,
        row.audioSeconds,
        row.inputTokens,
        row.outputTokens,
        row.costUsd,
        row.words,
      )

      changed(row.sessionId ?? undefined)
    },
    eraseText(sessionId: SessionId): void {
      db.prepare(
        `UPDATE usage SET text = '',
        bundle_id = COALESCE((SELECT bundle_id FROM history WHERE id = session_id), bundle_id),
        app_name = COALESCE((SELECT app_name FROM history WHERE id = session_id), app_name),
        project = COALESCE((SELECT project FROM history WHERE id = session_id), project)
        WHERE session_id = ?`,
      ).run(sessionId)

      changed(sessionId)
    },
    forSession(sessionId: SessionId): UsageRecord[] {
      return z.array(usageRecord).parse(
        db
          .prepare(
            `SELECT id, session_id AS sessionId, kind, created_at AS createdAt,
          provider, model, text, elapsed_ms AS elapsedMs, audio_seconds AS audioSeconds,
          input_tokens AS inputTokens, output_tokens AS outputTokens, cost_usd AS costUsd, words
          FROM usage WHERE session_id = ? ORDER BY id`,
          )
          .all(sessionId),
      )
    },
    /** Every row, or only the rows of one session. */
    list(sessionId?: SessionId): UsageEntry[] {
      return z.array(usageEntry).parse(
        db
          .prepare(
            `SELECT
        u.id, u.session_id AS sessionId, u.kind, u.created_at AS createdAt, u.provider, u.model, u.text,
        u.elapsed_ms AS elapsedMs, u.audio_seconds AS audioSeconds, u.input_tokens AS inputTokens,
        u.output_tokens AS outputTokens, u.cost_usd AS costUsd, u.words,
        COALESCE(h.bundle_id, u.bundle_id) AS bundleId, COALESCE(h.app_name, u.app_name) AS appName,
        COALESCE(h.project, u.project) AS project
        FROM usage u LEFT JOIN history h ON h.id = u.session_id
        ${sessionId === undefined ? '' : 'WHERE u.session_id = ?'}
        ORDER BY u.created_at DESC, u.id DESC`,
          )
          .all(...(sessionId === undefined ? [] : [sessionId]))
          .map(({ bundleId, appName, project, ...row }) => ({
            ...row,
            target: bundleId === null ? null : { bundleId, appName, project },
          })),
      )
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
