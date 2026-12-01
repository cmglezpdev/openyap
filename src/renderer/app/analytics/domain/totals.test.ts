import { describe, expect, it } from 'vitest'
import { rowsOf, session } from '@/analytics/domain/rows.fixture'
import { change, medianLatency, shownTotal, totals } from '@/analytics/domain/totals'
import { proxyUsageRow } from '@shared/usage.fixture'

describe('totals', () => {
  it('distinguishes genuine zero cost from unknown cost and excludes unknown values from medians', () => {
    const rows = rowsOf(
      { costUsd: 0, elapsedMs: 100 },
      { costUsd: null, elapsedMs: 300, sessionId: session(2) },
      { kind: 'cleanup', audioSeconds: null, costUsd: null, elapsedMs: null },
    )

    expect(totals(rows)).toMatchObject({
      requests: 3,
      cost: 0,
      missingCosts: 2,
      minutes: 2,
      transcriptions: 2,
    })

    expect(medianLatency(rows)).toBe(200)

    expect(totals(rowsOf({ costUsd: null, audioSeconds: null, words: null }))).toMatchObject({
      cost: null,
      minutes: null,
      words: null,
      missingCosts: 1,
      missingDurations: 1,
      missingWords: 1,
    })
  })

  it('is zero, not unknown, without requests', () => {
    expect(totals([])).toMatchObject({
      requests: 0,
      dictations: 0,
      words: 0,
      minutes: 0,
      cost: 0,
      wordsPerMinute: null,
    })

    expect(medianLatency([])).toBeNull()
  })

  it('counts transcription words only and computes WPM as a ratio of eligible totals', () => {
    expect(
      totals(
        rowsOf(
          { words: 2, audioSeconds: 1 },
          { words: 8, audioSeconds: 59 },
          { words: 3, audioSeconds: null },
          { words: 3, audioSeconds: 0 },
          { words: 0, audioSeconds: 60 },
          { kind: 'cleanup', words: 3, audioSeconds: null },
        ),
      ),
    ).toMatchObject({ words: 16, wordsPerMinute: 10, transcriptions: 5 })
  })

  it('handles absent word counts and duration without inventing infinite rates', () => {
    expect(totals(rowsOf({ words: null }, { words: 1, audioSeconds: null }))).toMatchObject({
      words: 1,
      missingWords: 1,
      wordsPerMinute: null,
    })
  })

  it('counts a session once, with its retries, and a request without a session alone', () => {
    expect(
      totals(
        rowsOf(
          { id: 1 },
          { id: 2 },
          { id: 3, kind: 'cleanup' },
          { id: 4, sessionId: session(2) },
          { id: 5, sessionId: null },
          { id: 6, sessionId: null },
        ),
      ).dictations,
    ).toBe(4)
  })

  it('accepts rows without a session, elapsed time or tokens', () => {
    const rows = [{ id: 1, ...proxyUsageRow }]

    expect(totals(rows)).toMatchObject({
      requests: 1,
      cost: 0.0006,
      missingCosts: 0,
      minutes: 12.5 / 60,
      words: 5,
    })

    expect(medianLatency(rows)).toBeNull()
  })

  it('keeps cost, word and duration totals of erased transcripts', () => {
    expect(totals(rowsOf({ text: '' }))).toEqual(totals(rowsOf({})))
  })

  it('shows no words or audio when every request is a cleanup', () => {
    const cleanups = totals(rowsOf({ kind: 'cleanup', audioSeconds: null }))

    expect(shownTotal(cleanups, 'words')).toBeNull()
    expect(shownTotal(cleanups, 'minutes')).toBeNull()
    expect(shownTotal(cleanups, 'cost')).toBe(0.01)
    expect(shownTotal(totals([]), 'words')).toBe(0)
  })

  it('compares only known values with something before', () => {
    expect(change(150, 100)).toBe(0.5)
    expect(change(0, 100)).toBe(-1)
    expect(change(5, 0)).toBeNull()
    expect(change(5, null)).toBeNull()
    expect(change(null, 5)).toBeNull()
  })
})
