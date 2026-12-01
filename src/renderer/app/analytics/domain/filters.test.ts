import { expect, test } from 'vitest'
import {
  emptyFilters,
  filterCount,
  filterRequests,
  histogram,
  listCounts,
  niceTop,
  toggleFilter,
  withRange,
} from '@/analytics/domain/filters'
import type { UsageFilters } from '@/analytics/domain/filters'
import { rowsOf } from '@/analytics/domain/rows.fixture'

const ids = (rows: ReturnType<typeof rowsOf>, filters: Partial<UsageFilters>) =>
  filterRequests(rows, { ...emptyFilters(), ...filters }).map((row) => row.id)

test('combines fields with AND and selected models with OR', () => {
  const rows = rowsOf(
    { id: 1, model: 'model/a', costUsd: 0.03 },
    { id: 2, model: 'model/b', costUsd: 0.04 },
    { id: 3, model: 'model/c', costUsd: 0.06 },
    { id: 4, model: 'model/a', costUsd: 0.02 },
    { id: 5, model: 'model/b', costUsd: null },
  )

  expect(ids(rows, { models: ['model/a', 'model/b'], ranges: { cost: [0.03, Infinity] } })).toEqual(
    [1, 2],
  )
})

test('excludes unknown values from every range and keeps both ends', () => {
  const rows = rowsOf(
    { id: 1 },
    { id: 10, kind: 'cleanup', audioSeconds: null, elapsedMs: null },
    { id: 11, audioSeconds: null, words: null },
  )

  expect(ids(rows, { ranges: { audio: [0, 60] } })).toEqual([1])
  expect(ids(rows, { ranges: { latency: [0, 400] } })).toEqual([1, 11])
  expect(ids(rows, { ranges: { words: [0, Infinity] } })).toEqual([1, 10])
})

test('tells a recorded zero cost from an unknown one', () => {
  const rows = rowsOf({ id: 1, costUsd: 0 }, { id: 2, costUsd: null })

  expect(ids(rows, { costAvailability: 'known' })).toEqual([1])
  expect(ids(rows, { costAvailability: 'unknown' })).toEqual([2])
})

test('filters by kind, app and project, where not pasted is not the same as no project', () => {
  const rows = rowsOf(
    { id: 1 },
    { id: 2, kind: 'cleanup', target: null },
    { id: 3, target: { bundleId: 'com.other', appName: 'Editor', project: null } },
  )

  expect(ids(rows, { kind: 'cleanup' })).toEqual([2])
  expect(ids(rows, { apps: ['app:com.other'] })).toEqual([3])
  expect(ids(rows, { apps: ['not-pasted'] })).toEqual([2])
  expect(ids(rows, { projects: ['no-project', 'project:OpenYap'] })).toEqual([1, 3])
})

test('keeps erased transcripts', () => {
  const rows = rowsOf({ text: '' })

  expect(filterRequests(rows, emptyFilters())).toEqual(rows)
})

test('counts every active filter, toggles lists and removes ranges', () => {
  let filters = toggleFilter(emptyFilters(), 'models', 'a')

  filters = toggleFilter(filters, 'models', 'b')
  filters = withRange({ ...filters, kind: 'cleanup' }, 'cost', [0, 1])
  expect(filterCount(filters)).toBe(4)
  filters = withRange(toggleFilter(filters, 'models', 'a'), 'cost', null)
  expect(filterCount(filters)).toBe(2)
  expect(filters.models).toEqual(['b'])
  expect(filters.ranges).toEqual({})
})

test('counts the values of a list and keeps the chosen ones without requests', () => {
  const rows = rowsOf({ model: 'a' }, { model: 'b' }, { model: 'b' })

  expect(listCounts(rows, 'models', ['gone', 'a'])).toEqual([
    ['b', 2],
    ['a', 1],
    ['gone', 0],
  ])
})

test('the slider top is round and holds the largest value', () => {
  expect(niceTop(0.0041)).toBe(0.005)
  expect(niceTop(59)).toBe(60)
  expect(niceTop(1000)).toBe(1000)
  expect(niceTop(0)).toBe(1)
  expect(histogram([0, 1, 5, 10], 10, 2)).toEqual([2, 2])
})
