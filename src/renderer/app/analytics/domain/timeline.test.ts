import { afterEach, describe, expect, it, vi } from 'vitest'
import { localDate, nextDay } from '@/analytics/domain/dates'
import { prepare } from '@/analytics/domain/rows'
import { on, rowsOf } from '@/analytics/domain/rows.fixture'
import {
  autoUnit,
  labelledBuckets,
  sparkline,
  ticksFor,
  timeline,
  unitsFor,
} from '@/analytics/domain/timeline'
import { proxyUsageRow } from '@shared/usage.fixture'

afterEach(() => vi.unstubAllEnvs())

describe('timeline', () => {
  it('fills empty calendar periods but retains null for periods with only unknown values', () => {
    const result = timeline(
      rowsOf(
        { ...on('2026-10-01'), costUsd: null, audioSeconds: null },
        { ...on('2026-10-03'), costUsd: 0.05 },
      ),
      { from: '2026-10-01', to: '2026-10-04' },
      'day',
    )

    expect(result.map((bucket) => bucket.from)).toEqual([
      '2026-10-01',
      '2026-10-02',
      '2026-10-03',
      '2026-10-04',
    ])

    expect(result.map((bucket) => bucket.totals.cost)).toEqual([null, 0, 0.05, 0])
    expect(result.map((bucket) => bucket.totals.minutes)).toEqual([null, 0, 1, 0])
    expect(result.map((bucket) => bucket.totals.requests)).toEqual([1, 0, 1, 0])
  })

  it('counts the words of transcriptions, including retries, and none of cleanups', () => {
    const rows = rowsOf(
      { words: 10 },
      { id: 2, words: 20 },
      { id: 3, kind: 'cleanup', words: 999 },
      { id: 4, ...on('2026-10-03'), words: null },
    )

    const buckets = timeline(rows, { from: '2026-10-01', to: '2026-10-03' }, 'day')

    expect(buckets.map((bucket) => bucket.totals.words)).toEqual([30, 0, null])
  })

  it('groups weeks Monday to Sunday across a year boundary', () => {
    const result = timeline(
      rowsOf(on('2027-01-03'), on('2027-01-04')),
      { from: '2027-01-03', to: '2027-01-04' },
      'week',
    )

    expect(result.map((bucket) => [bucket.from, bucket.to, bucket.totals.requests])).toEqual([
      ['2026-12-28', '2027-01-03', 1],
      ['2027-01-04', '2027-01-10', 1],
    ])
  })

  it('steps through calendar days around daylight-saving changes', () => {
    vi.stubEnv('TZ', 'America/New_York')
    expect(new Date(2026, 2, 8).getTimezoneOffset()).toBe(300)
    expect(new Date(2026, 2, 9).getTimezoneOffset()).toBe(240)

    expect(
      timeline([], { from: '2026-03-07', to: '2026-03-09' }, 'day').map((bucket) => bucket.from),
    ).toEqual(['2026-03-07', '2026-03-08', '2026-03-09'])
  })

  it('fills missing months without moving the period boundaries', () => {
    const rows = [
      ...rowsOf(on('2026-01-31'), on('2026-03-01')),
      ...prepare([{ id: 1, ...proxyUsageRow, target: null }]),
    ]

    expect(
      timeline(rows, { from: '2026-01-31', to: '2026-03-02' }, 'month').map((bucket) => [
        bucket.from,
        bucket.label,
        bucket.totals.requests,
      ]),
    ).toEqual([
      ['2026-01-01', 'January 2026', 1],
      ['2026-02-01', 'February 2026', 0],
      ['2026-03-01', 'March 2026', 2],
    ])
  })

  it('uses hours up to now, with the first and the last instant of a day', () => {
    const start = localDate('2026-10-01')
    const end = nextDay(start)

    const rows = rowsOf(
      { createdAt: start.toISOString() },
      { createdAt: new Date(end.getTime() - 1).toISOString() },
    )

    const day = { from: '2026-10-01', to: '2026-10-01' }
    const buckets = timeline(rows, day, 'hour')

    expect(buckets).toHaveLength((end.getTime() - start.getTime()) / 3_600_000)
    expect(buckets[0]?.totals.requests).toBe(1)
    expect(buckets.at(-1)?.totals.requests).toBe(1)
    expect(buckets[0]).toMatchObject({ tick: 'Oct 1', startsDay: true })
    expect(buckets[9]).toMatchObject({ tick: '9 AM', label: 'Oct 1, 9 AM to 10 AM' })

    expect(timeline([], day, 'hour', new Date(2026, 9, 1, 12, 30))).toHaveLength(13)
  })

  it('groups the hours of DST transition dates without losing or duplicating requests', () => {
    vi.stubEnv('TZ', 'America/New_York')
    expect(new Date(2026, 2, 8).getTimezoneOffset()).toBe(300)
    expect(new Date(2026, 2, 9).getTimezoneOffset()).toBe(240)

    for (const date of ['2026-03-08', '2026-11-01']) {
      const start = localDate(date)
      const end = nextDay(start)
      const rows: ReturnType<typeof rowsOf> = []

      for (let time = start.getTime(); time < end.getTime(); time += 3_600_000)
        rows.push(...rowsOf({ createdAt: new Date(time).toISOString() }))

      const buckets = timeline(rows, { from: date, to: date }, 'hour', new Date(2026, 11, 1))

      expect(buckets).toHaveLength(date === '2026-03-08' ? 23 : 25)
      expect(buckets).toHaveLength(rows.length)
      expect(buckets.every((bucket) => bucket.totals.requests === 1)).toBe(true)
    }
  })

  it('offers the units that give a readable number of bars', () => {
    expect(unitsFor(1)).toEqual(['hour'])
    expect(unitsFor(3)).toEqual(['hour', 'day'])
    expect(unitsFor(30)).toEqual(['day', 'week'])
    expect(unitsFor(365)).toEqual(['week', 'month'])
    expect([1, 30, 365, 900].map(autoUnit)).toEqual(['hour', 'day', 'week', 'month'])
    for (const days of [1, 2, 7, 15, 60, 186, 400, 2000])
      expect(unitsFor(days)).toContain(autoUnit(days))
  })
})

describe('drawing', () => {
  it('keeps all metric totals in a sparkline of at most 24 points', () => {
    const rows = rowsOf(
      ...Array.from({ length: 90 }, (_, index) => ({
        createdAt: new Date(2026, 0, index + 1).toISOString(),
        costUsd: index / 100,
      })),
    )

    const buckets = timeline(rows, { from: '2026-01-01', to: '2026-03-31' }, 'day')
    const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

    expect(sparkline(buckets, 'words').length).toBeLessThanOrEqual(24)
    expect(sum(sparkline(buckets, 'words'))).toBe(180)
    expect(sum(sparkline(buckets, 'cost'))).toBeCloseTo(40.05)
    expect(sparkline([], 'words')).toEqual([])
  })

  it('steps the axis by round numbers, and audio under a minute by seconds', () => {
    expect(ticksFor(271, 'words')).toEqual([0, 100, 200, 300])
    expect(ticksFor(2, 'requests')).toEqual([0, 1, 2])
    expect(ticksFor(0.0093, 'cost')).toEqual([0, 0.005, 0.01])
    expect(ticksFor(0.5, 'minutes').map((value) => Math.round(value * 60))).toEqual([0, 10, 20, 30])
    expect(ticksFor(0, 'words')).toEqual([0])
  })

  it('always labels the newest bar, and labels hours from midnight', () => {
    const days = timeline([], { from: '2026-11-02', to: '2026-12-01' }, 'day')
    const labelled = labelledBuckets(days, 'day', 10)

    expect(labelled).toHaveLength(10)
    expect(labelled.at(-1)).toBe('2026-12-01')

    const hours = timeline([], { from: '2026-11-29', to: '2026-11-30' }, 'hour')

    expect(
      hours
        .filter((bucket) => labelledBuckets(hours, 'hour', 9).includes(bucket.key))
        .map((bucket) => bucket.tick),
    ).toEqual(['Nov 29', '6 AM', '12 PM', '6 PM', 'Nov 30', '6 AM', '12 PM', '6 PM'])
  })
})
