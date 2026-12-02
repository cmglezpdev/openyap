import { expect, test } from 'vitest'
import {
  modelBreakdown,
  placeBreakdown as breakdown,
  rankModels,
} from '@/analytics/domain/breakdown'
import { entry, rowsOf, session } from '@/analytics/domain/rows.fixture'
import { prepare } from '@/analytics/domain/rows'
import type { PlaceKind, UsageRow } from '@/analytics/domain/rows'
import { proxyUsageRow } from '@shared/usage.fixture'

const placeBreakdown = (rows: UsageRow[], kind: PlaceKind) =>
  breakdown(rows, kind).map(({ label, words, dictations }) => ({ label, words, dictations }))

test('app and project totals count each session once using its latest transcription in any input order', () => {
  const entries = rowsOf(
    { words: 10 },
    { id: 2, words: 20 },
    { id: 3, kind: 'cleanup', words: 999 },
    { id: 4, sessionId: session(2), words: 7 },
    { id: 5, sessionId: session(3), target: null, words: 3 },
    { id: 6, sessionId: session(4), target: null, kind: 'cleanup', words: 999 },
  )

  const apps = [
    { label: 'Editor', words: 27, dictations: 2 },
    { label: 'Not pasted', words: 3, dictations: 2 },
  ]

  expect(placeBreakdown(entries, 'app')).toEqual(apps)
  expect(placeBreakdown(entries.toReversed(), 'app')).toEqual(apps)

  expect(placeBreakdown(entries, 'project')).toEqual([
    { label: 'OpenYap', words: 27, dictations: 2 },
    apps[1],
  ])

  expect(placeBreakdown([], 'app')).toEqual([])
})

test('latest timestamp wins before id, groups apps by bundle id, and distinguishes an app with no project from not pasted', () => {
  const entries = rowsOf(
    { id: 10, words: 3 },
    { id: 2, words: 20, createdAt: new Date(2026, 9, 2).toISOString() },
    {
      sessionId: session(2),
      target: { bundleId: 'com.other', appName: 'Editor', project: null },
      words: null,
    },
  )

  expect(placeBreakdown(entries, 'app')).toEqual([
    { label: 'Editor', words: 20, dictations: 1 },
    { label: 'Editor', words: 0, dictations: 1 },
  ])

  expect(placeBreakdown(entries, 'project')).toEqual([
    { label: 'OpenYap', words: 20, dictations: 1 },
    { label: 'No project', words: 0, dictations: 1 },
  ])
})

test('rows without a session are left out of the app and project totals', () => {
  const entries = rowsOf({ sessionId: null, words: 500 }, { id: 2, words: 4 })
  const proxy = prepare([{ id: 1, ...proxyUsageRow, target: null }])

  expect(placeBreakdown(entries, 'app')).toEqual([{ label: 'Editor', words: 4, dictations: 1 }])
  expect(placeBreakdown(proxy, 'app')).toEqual([])
  expect(placeBreakdown(proxy, 'project')).toEqual([])
})

test('a place that is not an app stays last, even with the most words', () => {
  expect(
    breakdown(rowsOf({ words: 5 }, { sessionId: session(2), target: null, words: 900 }), 'app'),
  ).toMatchObject([
    { id: 'app:com.editor', none: false },
    { id: 'not-pasted', none: true },
  ])
})

test('models carry their totals and the median of their own latencies', () => {
  expect(
    modelBreakdown(
      rowsOf(
        { model: 'a', elapsedMs: 100 },
        { model: 'a', elapsedMs: 300, sessionId: session(2) },
        { model: 'a', elapsedMs: null, sessionId: session(3) },
        { model: 'b', kind: 'cleanup', audioSeconds: null, elapsedMs: null, costUsd: null },
      ),
    ),
  ).toMatchObject([
    { id: 'a', latency: 200, totals: { requests: 3, dictations: 3, words: 6 } },
    { id: 'b', latency: null, totals: { requests: 1, cost: null, transcriptions: 0 } },
  ])
})

test('ranks models by the metric and keeps unknown-only models behind zero-cost ones', () => {
  const models = modelBreakdown(
    prepare([
      entry({ model: 'unknown', costUsd: null }),
      entry({ model: 'free', costUsd: 0 }),
      entry({ model: 'paid', costUsd: 1, words: 1 }),
      entry({ model: 'cleaner', kind: 'cleanup', costUsd: 2 }),
      entry({ model: 'cleaner', kind: 'cleanup', costUsd: 2 }),
    ]),
  )

  const ids = (metric: Parameters<typeof rankModels>[1]) =>
    rankModels(models, metric).map((model) => model.id)

  expect(ids('cost')).toEqual(['cleaner', 'paid', 'free', 'unknown'])
  expect(ids('words').at(-1)).toBe('cleaner')
  expect(ids('requests')[0]).toBe('cleaner')
})
