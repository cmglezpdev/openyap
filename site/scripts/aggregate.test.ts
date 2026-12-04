import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { aggregate } from './aggregate'

describe('site stats export', () => {
  it('aggregates usage in UTC without exporting dictated text', () => {
    const db = new DatabaseSync(':memory:')

    try {
      db.exec(
        'create table usage (kind text, created_at text, model text, elapsed_ms real, audio_seconds real, cost_usd real, words integer, text text)',
      )

      const insert = db.prepare('insert into usage values (?, ?, ?, ?, ?, ?, ?, ?)')
      const secret = 'PRIVATE_SENTINEL_DICTATION'

      insert.run('transcription', '2026-12-01T03:00:00Z', 'speech', 1000, 30, 0.02, 60, secret)
      insert.run('transcription', '2026-12-01T03:30:00Z', 'speech', 2000, 60, 0.04, 120, secret)
      insert.run('cleanup', '2026-12-01T03:31:00Z', 'clean', 500, null, 0.01, 170, secret)
      insert.run('transcription', '2026-12-02T23:00:00Z', 'speech', 2500, 10, 0.01, 20, secret)

      const result = aggregate(db, '2026-12-03')

      expect(result.totals).toEqual({
        dictations: 3,
        words: 200,
        audioSeconds: 100,
        costUsd: 0.08,
        wordsPerMinute: 120,
      })

      expect(result.daily).toEqual([
        {
          date: '2026-12-01',
          dictations: 2,
          words: 180,
          audioSeconds: 90,
          costUsd: 0.07,
          transcribeMs: 1500,
          cleanupMs: 500,
        },
        {
          date: '2026-12-02',
          dictations: 1,
          words: 20,
          audioSeconds: 10,
          costUsd: 0.01,
          transcribeMs: 2500,
          cleanupMs: null,
        },
      ])

      expect(result.byHourUtc).toEqual(
        Array.from({ length: 24 }, (_, h) => (h === 3 ? 2 : h === 23 ? 1 : 0)),
      )

      expect(result.models).toEqual([
        {
          kind: 'transcription',
          model: 'speech',
          requests: 3,
          avgMs: 1833,
          words: 200,
          costUsd: 0.07,
        },
        { kind: 'cleanup', model: 'clean', requests: 1, avgMs: 500, words: 170, costUsd: 0.01 },
      ])

      expect(JSON.stringify(result)).not.toContain(secret)
    } finally {
      db.close()
    }
  })
})
