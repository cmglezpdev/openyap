import { expect, test } from 'vitest'
import { sessionId } from '@shared/session'
import type { UsageEntry } from '@shared/usage'
import { targetBreakdown, wordsSeries } from '@/analytics/domain/words'
import { emptyFilters } from '@/analytics/domain/filters'

const row = (overrides: Partial<UsageEntry> = {}): UsageEntry => ({
  id: 1,
  sessionId: sessionId.parse('00000000-0000-0000-0000-000000000001'),
  kind: 'transcription',
  createdAt: new Date(2026, 9, 1, 12).toISOString(),
  provider: 'gateway',
  model: 'whisper',
  text: 'Complete result',
  elapsedMs: 100,
  audioSeconds: 60,
  words: 10,
  costUsd: null,
  inputTokens: null,
  outputTokens: null,
  target: { bundleId: 'com.editor', appName: 'Editor', project: 'OpenYap' },
  ...overrides,
})

test('word series count transcription requests, including retries, and fill idle periods', () => {
  const rows = [
    row(),
    row({ id: 2, words: 20 }),
    row({ id: 3, kind: 'cleanup', words: 999 }),
    row({ id: 4, createdAt: new Date(2026, 9, 3, 8).toISOString(), words: null }),
    row({ id: 5, createdAt: new Date(2026, 10, 2, 8).toISOString(), words: 5 }),
  ]

  const filters = { ...emptyFilters(), from: '2026-10-01', to: '2026-10-03' }

  expect(
    wordsSeries(rows.slice(0, 4), filters, 'day').map((point) => [point.period, point.value]),
  ).toEqual([
    ['2026-10-01', 30],
    ['2026-10-02', 0],
    ['2026-10-03', 0],
  ])

  expect(
    wordsSeries(rows, emptyFilters(), 'month').map((point) => [point.period, point.value]),
  ).toEqual([
    ['2026-10-01', 30],
    ['2026-11-01', 5],
  ])

  expect(wordsSeries(rows, emptyFilters(), 'week')[0]).toMatchObject({
    period: '2026-09-28',
    end: '2026-10-04',
    series: 'Words',
  })

  expect(wordsSeries([], emptyFilters(), 'day')).toEqual([])
})

test('app and project totals count each session once using its latest transcription in any input order', () => {
  const entries = [
    row(),
    row({ id: 2, words: 20 }),
    row({ id: 3, kind: 'cleanup', words: 999 }),
    row({ id: 4, sessionId: sessionId.parse('00000000-0000-0000-0000-000000000002'), words: 7 }),
    row({
      id: 5,
      sessionId: sessionId.parse('00000000-0000-0000-0000-000000000003'),
      target: null,
      words: 3,
    }),
    row({
      id: 6,
      sessionId: sessionId.parse('00000000-0000-0000-0000-000000000004'),
      target: null,
      kind: 'cleanup',
      words: 999,
    }),
  ]

  const apps = [
    { label: 'Editor', words: 27, dictations: 2 },
    { label: 'Not pasted', words: 3, dictations: 2 },
  ]

  expect(targetBreakdown(entries, 'app')).toEqual(apps)
  expect(targetBreakdown(entries.toReversed(), 'app')).toEqual(apps)

  expect(targetBreakdown(entries, 'project')).toEqual([
    { label: 'OpenYap', words: 27, dictations: 2 },
    apps[1],
  ])

  expect(targetBreakdown([], 'app')).toEqual([])
})

test('latest timestamp wins before id, groups apps by bundle id, and distinguishes an app with no project from not pasted', () => {
  const entries = [
    row({ id: 10, words: 3 }),
    row({ id: 2, words: 20, createdAt: new Date(2026, 9, 2).toISOString() }),
    row({
      sessionId: sessionId.parse('00000000-0000-0000-0000-000000000002'),
      target: { bundleId: 'com.other', appName: 'Editor', project: null },
      words: null,
    }),
  ]

  expect(targetBreakdown(entries, 'app')).toEqual([
    { label: 'Editor', words: 20, dictations: 1 },
    { label: 'Editor', words: 0, dictations: 1 },
  ])

  expect(targetBreakdown(entries, 'project')).toEqual([
    { label: 'OpenYap', words: 20, dictations: 1 },
    { label: 'No project', words: 0, dictations: 1 },
  ])
})

test('rows without a session are left out of the app and project totals', () => {
  const entries = [row({ sessionId: null, words: 500 }), row({ id: 2, words: 4 })]

  expect(targetBreakdown(entries, 'app')).toEqual([{ label: 'Editor', words: 4, dictations: 1 }])
})
