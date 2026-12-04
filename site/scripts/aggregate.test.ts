import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { aggregate } from './aggregate'

describe('site stats export', () => {
  it('aggregates usage in UTC without exporting dictated text', () => {
    const db = new DatabaseSync(':memory:')

    try {
      db.exec(
        'create table usage (id integer primary key, session_id text, kind text, created_at text, model text, elapsed_ms real, audio_seconds real, cost_usd real, words integer, text text)',
      )

      const insert = db.prepare(
        'insert into usage (session_id, kind, created_at, model, elapsed_ms, audio_seconds, cost_usd, words, text) values (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )

      const secret = 'PRIVATE_SENTINEL_DICTATION'

      insert.run('a', 'transcription', '2026-12-01T03:00:00Z', 'speech', 1000, 30, 0.02, 60, secret)

      insert.run(
        'b',
        'transcription',
        '2026-12-01T03:30:00Z',
        'speech',
        2000,
        60,
        0.04,
        120,
        secret,
      )

      insert.run('b', 'cleanup', '2026-12-01T03:31:00Z', 'clean', 500, null, 0.01, 170, secret)

      // Transcribing dictation b again adds a request, words and audio, but not a dictation.
      insert.run(
        'b',
        'transcription',
        '2026-12-01T03:40:00Z',
        'speech',
        1500,
        60,
        0.03,
        120,
        secret,
      )

      // A request without a session counts as its own dictation.
      insert.run(
        null,
        'transcription',
        '2026-12-02T23:00:00Z',
        'speech',
        2500,
        10,
        0.01,
        20,
        secret,
      )

      const result = aggregate(db, '2026-12-03')

      expect(result.totals).toEqual({
        dictations: 3,
        words: 320,
        audioSeconds: 160,
        costUsd: 0.11,
        wordsPerMinute: 120,
      })

      expect(result.daily).toEqual([
        {
          date: '2026-12-01',
          dictations: 2,
          transcriptions: 3,
          cleanups: 1,
          words: 300,
          audioSeconds: 150,
          costUsd: 0.1,
          transcribeMs: 1500,
          cleanupMs: 500,
        },
        {
          date: '2026-12-02',
          dictations: 1,
          transcriptions: 1,
          cleanups: 0,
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
          requests: 4,
          avgMs: 1750,
          words: 320,
          costUsd: 0.1,
        },
        { kind: 'cleanup', model: 'clean', requests: 1, avgMs: 500, words: 170, costUsd: 0.01 },
      ])

      expect(JSON.stringify(result)).not.toContain(secret)
    } finally {
      db.close()
    }
  })
})
