import { expect, test } from 'vitest'
import type { DateRange } from '@/analytics/domain/dates'
import { emptyFilters } from '@/analytics/domain/filters'
import { on, rowsOf } from '@/analytics/domain/rows.fixture'
import { analyticsView } from '@/analytics/domain/view'

const today = '2026-12-01'
const now = new Date(2026, 11, 1, 15)

const view = (
  rows: ReturnType<typeof rowsOf>,
  range: DateRange = { preset: '30d' },
  filters = emptyFilters(),
) => analyticsView(rows, { range, filters, unit: null }, today, now)

test('starts the chart of a new user at the first request and compares with nothing', () => {
  const result = view(rowsOf(on('2026-12-01'), on('2026-11-29')))

  expect(result).toMatchObject({ trimmed: true, unit: 'hour', units: ['hour', 'day'] })
  expect(result.previous).toBeNull()
  expect(result.buckets[0]?.from).toBe('2026-11-29')
  expect(result.buckets.at(-1)?.tick).toBe('3 PM')
  expect(result.totals.requests).toBe(2)
})

test('compares a range with the days of the same length just before', () => {
  const rows = rowsOf(
    on('2026-12-01'),
    on('2026-11-02'),
    on('2026-11-01'),
    on('2026-10-03'),
    on('2026-10-02'),
    on('2026-01-01'),
  )

  expect(view(rows).totals.requests).toBe(2)
  expect(view(rows).previous?.requests).toBe(2)
  expect(view(rows, { preset: 'all' }).previous).toBeNull()
  expect(view(rows, { preset: 'all' }).totals.requests).toBe(6)
})

test('filters the calendar over all days and leaves the streak over all history', () => {
  const rows = rowsOf(
    { ...on('2026-12-01'), model: 'a' },
    { ...on('2026-11-30'), model: 'b' },
    { ...on('2026-03-01'), model: 'a' },
  )

  const result = view(rows, { preset: '7d' }, { ...emptyFilters(), models: ['a'] })

  expect([...result.daily.keys()]).toEqual(['2026-12-01', '2026-03-01'])
  expect(result.streaks).toEqual({ current: 2, longest: 2 })
  expect(result.totals.requests).toBe(1)
  expect(result.inRange).toHaveLength(2)
})

test('keeps the chosen unit only while the range offers it', () => {
  const rows = rowsOf(on('2026-12-01'), on('2025-01-01'))

  const unit = (range: DateRange) =>
    analyticsView(rows, { range, filters: emptyFilters(), unit: 'week' }, today, now).unit

  expect(unit({ preset: '30d' })).toBe('week')
  expect(unit({ preset: '7d' })).toBe('day')
})

test('draws an empty page without requests', () => {
  const result = view([])

  expect(result.totals).toMatchObject({ requests: 0, words: 0, cost: 0 })
  expect(result.first).toBeNull()
  expect(result.weeks.flat()).toHaveLength(371)
  expect(result.models).toEqual([])
})
