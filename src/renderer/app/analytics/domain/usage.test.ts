import { describe, expect, it } from 'vitest'
import { comparison, summarize, timeline, timelineSeries } from '@/analytics/domain/analytics'
import { dateInput, datePreset, localDate, startOfPeriod } from '@/analytics/domain/dates'
import {
  activeFilterLabels,
  emptyFilters,
  filterErrors,
  filterRequests,
} from '@/analytics/domain/filters'
import type { UsageRecord } from '@shared/usage'
import { sessionId } from '@shared/session'
import { proxyUsageRow } from '@shared/usage.fixture'
import type { UsageEntry } from '@shared/usage'
import { targetBreakdown, wordsSeries } from '@/analytics/domain/words'

function row(overrides: Partial<UsageRecord> = {}): UsageRecord {
  return {
    id: 1,
    sessionId: sessionId.parse('00000000-0000-0000-0000-000000000001'),
    provider: 'gateway',
    inputTokens: null,
    outputTokens: null,
    kind: 'transcription',
    createdAt: '2026-10-01T12:00:00Z',
    model: 'openai/whisper-1',
    words: 2,
    costUsd: 0.01,
    text: 'Complete result',
    elapsedMs: 400,
    audioSeconds: 60,
    ...overrides,
  }
}

describe('selection and analytics', () => {
  it('combines fields with AND and selected models with OR', () => {
    const filters = {
      ...emptyFilters(),
      from: '2026-10-01',
      to: '2026-10-02',
      models: ['model/a', 'model/b'],
      cost: { operator: 'gt' as const, min: '0.02', max: '' },
    }

    const rows = [
      row({ id: 1, model: 'model/a', costUsd: 0.03 }),
      row({ id: 2, model: 'model/b', costUsd: 0.04 }),
      row({ id: 3, model: 'model/c', costUsd: 0.06 }),
      row({ id: 4, model: 'model/a', costUsd: 0.02 }),
      row({ id: 5, model: 'model/b', costUsd: null }),
    ]

    expect(filterRequests(rows, filters)).toEqual(rows.slice(0, 2))

    expect(summarize(filterRequests(rows, filters))).toMatchObject({
      count: 2,
      cost: 0.07,
    })
  })

  it('filters result text and unknown costs', () => {
    const matching = row({ id: 2, text: 'Meeting TRANSCRIPT', costUsd: null })

    expect(
      filterRequests([row(), matching], {
        ...emptyFilters(),
        query: 'transcript',
        costAvailability: 'unknown',
      }),
    ).toEqual([matching])

    expect(filterRequests([row(), matching], { ...emptyFilters(), query: '  meeting ' })).toEqual([
      matching,
    ])

    expect(filterRequests([row()], { ...emptyFilters(), query: 'absent' })).toEqual([])

    expect(
      filterRequests([row(), matching], { ...emptyFilters(), costAvailability: 'known' }),
    ).toEqual([row()])
  })

  it('matches record ids exactly and excludes unknown audio and elapsed values from ranges', () => {
    const rows = [
      row({ id: 1 }),
      row({ id: 10, kind: 'cleanup', audioSeconds: null, elapsedMs: null }),
      row({ id: 11, audioSeconds: null }),
    ]

    expect(filterRequests(rows, { ...emptyFilters(), identifier: '1' })).toEqual([rows[0]])
    expect(filterRequests(rows, { ...emptyFilters(), identifier: ' 10 ' })).toEqual([rows[1]])
    expect(filterRequests(rows, { ...emptyFilters(), identifier: 'transcription:1' })).toEqual([])

    expect(
      filterRequests(rows, {
        ...emptyFilters(),
        audio: { operator: 'between', min: '0', max: '60' },
      }),
    ).toEqual([rows[0]])

    expect(
      filterRequests(rows, {
        ...emptyFilters(),
        elapsed: { operator: 'lt', min: '500', max: '' },
      }),
    ).toEqual([rows[0], rows[2]])
  })

  it('rejects contradictory and negative ranges without silently returning unfiltered data', () => {
    const filters = {
      ...emptyFilters(),
      from: '2026-10-03',
      to: '2026-10-01',
      cost: { operator: 'between' as const, min: '4', max: '2' },
    }

    expect(filterErrors(filters)).toHaveLength(2)
    expect(filterRequests([row()], filters)).toEqual([])

    expect(
      filterErrors({
        ...emptyFilters(),
        elapsed: { operator: 'gt', min: '-1', max: '' },
      }),
    ).toHaveLength(1)

    expect(
      filterErrors({
        ...emptyFilters(),
        audio: { operator: 'between', min: 'abc', max: '' },
      }),
    ).toHaveLength(1)
  })

  it('describes every active filter and nothing else', () => {
    expect(activeFilterLabels(emptyFilters())).toEqual([])

    expect(
      activeFilterLabels({
        ...emptyFilters(),
        from: '2026-10-01',
        kind: 'cleanup',
        models: ['a', 'b'],
        query: ' words ',
        identifier: '7',
        costAvailability: 'known',
        cost: { operator: 'gt', min: '0.01', max: '' },
        audio: { operator: 'between', min: '', max: '30' },
        elapsed: { operator: 'lt', min: '900', max: '' },
      }),
    ).toEqual([
      '2026-10-01 → Today',
      'Cleanup',
      '2 model(s)',
      'Text: words',
      'ID: 7',
      'With cost',
      'USD > 0.01',
      'Audio, s: 0 to 30',
      'Elapsed, ms < 900',
    ])
  })

  it('distinguishes genuine zero cost from unknown cost and excludes unknown values from medians', () => {
    const rows = [
      row({ costUsd: 0, elapsedMs: 100 }),
      row({ costUsd: null, elapsedMs: 300 }),
      row({
        kind: 'cleanup',
        audioSeconds: null,
        costUsd: null,
        elapsedMs: null,
      }),
    ]

    expect(summarize(rows)).toMatchObject({
      count: 3,
      cost: 0,
      missingCosts: 2,
      minutes: 2,
      audioCount: 2,
      medianElapsed: 200,
      knownElapsed: 2,
    })

    expect(summarize([row({ costUsd: null, audioSeconds: null })])).toMatchObject({
      cost: null,
      minutes: null,
    })

    expect(summarize([])).toMatchObject({
      count: 0,
      cost: null,
      minutes: null,
      medianElapsed: null,
    })
  })

  it('fills empty calendar periods but retains null for periods with only unknown costs', () => {
    const rows = [
      row({ createdAt: localDate('2026-10-01').toISOString(), costUsd: null }),
      row({ createdAt: localDate('2026-10-03').toISOString(), costUsd: 0.05 }),
    ]

    const result = timeline(
      rows,
      { ...emptyFilters(), from: '2026-10-01', to: '2026-10-04' },
      'day',
    )

    expect(result.map((bucket) => bucket.date)).toEqual([
      '2026-10-01',
      '2026-10-02',
      '2026-10-03',
      '2026-10-04',
    ])

    expect(result.map((bucket) => bucket.cost)).toEqual([null, 0, 0.05, 0])
    expect(result.map((bucket) => bucket.requests)).toEqual([1, 0, 1, 0])
  })

  it('groups weeks Monday to Sunday across a year boundary', () => {
    expect(dateInput(startOfPeriod(localDate('2027-01-03'), 'week'))).toBe('2026-12-28')

    const rows = [
      row({ createdAt: localDate('2027-01-03').toISOString() }),
      row({ createdAt: localDate('2027-01-04').toISOString() }),
    ]

    const result = timeline(rows, emptyFilters(), 'week')

    expect(result.map((bucket) => [bucket.date, bucket.end, bucket.requests])).toEqual([
      ['2026-12-28', '2027-01-03', 1],
      ['2027-01-04', '2027-01-10', 1],
    ])
  })

  it('steps through calendar days around daylight-saving changes', () => {
    const rows = [
      row({ createdAt: localDate('2026-03-07').toISOString() }),
      row({ createdAt: localDate('2026-03-09').toISOString() }),
    ]

    expect(timeline(rows, emptyFilters(), 'day').map((bucket) => bucket.date)).toEqual([
      '2026-03-07',
      '2026-03-08',
      '2026-03-09',
    ])
  })

  it('fills missing months and years without moving the period boundaries', () => {
    const months = [
      row({ createdAt: localDate('2026-01-31').toISOString() }),
      row({ createdAt: localDate('2026-03-01').toISOString() }),
    ]

    expect(
      timeline(months, emptyFilters(), 'month').map((bucket) => [bucket.date, bucket.requests]),
    ).toEqual([
      ['2026-01-01', 1],
      ['2026-02-01', 0],
      ['2026-03-01', 1],
    ])

    const years = [
      row({ createdAt: localDate('2025-12-31').toISOString() }),
      row({ createdAt: localDate('2027-01-01').toISOString() }),
    ]

    expect(
      timeline(years, emptyFilters(), 'year').map((bucket) => [bucket.date, bucket.requests]),
    ).toEqual([
      ['2025-01-01', 1],
      ['2026-01-01', 0],
      ['2027-01-01', 1],
    ])
  })

  it('accumulates only known costs and counts every stored request', () => {
    const rows = [
      row({ costUsd: 0.02, createdAt: localDate('2026-10-01').toISOString() }),
      row({
        costUsd: null,
        createdAt: localDate('2026-10-02').toISOString(),
      }),
      row({ costUsd: 0.03, createdAt: localDate('2026-10-03').toISOString() }),
    ]

    const buckets = timeline(rows, emptyFilters(), 'day')

    expect(timelineSeries(buckets, 'cost', true).map((point) => point.value)).toEqual([0.02, 0.05])

    const counts = timelineSeries(buckets, 'requests', false)

    expect(counts.map((point) => point.value)).toEqual([1, 1, 1])
    expect(counts.every((point) => point.series === 'Requests')).toBe(true)
    expect(counts.reduce((total, point) => total + point.value, 0)).toBe(3)
  })

  it('filters a complete local day using UTC timestamps', () => {
    const before = new Date(2026, 9, 1, 0, 0, 0, -1)
    const first = new Date(2026, 9, 1)
    const last = new Date(2026, 9, 2, 0, 0, 0, -1)
    const after = new Date(2026, 9, 2)

    const rows = [before, first, last, after].map((date) => row({ createdAt: date.toISOString() }))

    expect(
      filterRequests(rows, {
        ...emptyFilters(),
        from: '2026-10-01',
        to: '2026-10-01',
      }),
    ).toEqual(rows.slice(1, 3))
  })

  it('uses calendar days for quick ranges', () => {
    expect(datePreset('7', new Date(2026, 9, 17, 22))).toEqual({
      from: '2026-10-11',
      to: '2026-10-17',
    })

    expect(datePreset('month', new Date(2026, 9, 17))).toEqual({
      from: '2026-10-01',
      to: '2026-10-17',
    })
  })

  it('compares by kind with its own labels and counts every request', () => {
    expect(
      comparison([row(), row({ kind: 'cleanup', audioSeconds: null }), row()], 'kind', 'requests'),
    ).toEqual([
      { label: 'Transcription', value: 2, missing: 0 },
      { label: 'Text cleanup', value: 1, missing: 0 },
    ])

    expect(
      comparison([row(), row({ kind: 'cleanup', audioSeconds: null })], 'kind', 'minutes'),
    ).toEqual([
      { label: 'Transcription', value: 1, missing: 0 },
      { label: 'Text cleanup', value: null, missing: 0 },
    ])
  })

  it('keeps unknown-only groups distinct from zero-cost groups in comparisons', () => {
    expect(
      comparison(
        [row({ model: 'a', costUsd: null }), row({ model: 'b', costUsd: 0 })],
        'model',
        'cost',
      ),
    ).toEqual([
      { label: 'b', value: 0, missing: 0 },
      { label: 'a', value: null, missing: 1 },
    ])
  })
})

describe('rows without a session, elapsed time or tokens', () => {
  const entries: UsageEntry[] = [{ id: 1, ...proxyUsageRow, target: null }]

  it('count in the summary without inventing an elapsed time', () => {
    expect(summarize(entries)).toMatchObject({
      count: 1,
      cost: 0.0006,
      missingCosts: 0,
      minutes: 12.5 / 60,
      medianElapsed: null,
      knownElapsed: 0,
    })
  })

  it('pass the filters, fill the timeline and count their words', () => {
    expect(filterRequests(entries, emptyFilters())).toEqual(entries)
    expect(timeline(entries, emptyFilters(), 'month').map((bucket) => bucket.requests)).toEqual([1])
    expect(wordsSeries(entries, emptyFilters(), 'day').map((day) => day.value)).toEqual([5])
  })

  it('stay out of the app and project breakdown', () => {
    expect(targetBreakdown(entries, 'app')).toEqual([])
    expect(targetBreakdown(entries, 'project')).toEqual([])
  })
})

it('erased transcripts still summarize and filter while preserving cost, word and duration totals', () => {
  const erased = row({ text: '' })

  expect(filterRequests([erased], emptyFilters())).toEqual([erased])
  expect(filterRequests([erased], { ...emptyFilters(), query: 'Complete' })).toEqual([])
  expect(summarize([erased])).toEqual(summarize([row()]))

  expect(wordsSeries([erased], emptyFilters(), 'day')).toEqual(
    wordsSeries([row()], emptyFilters(), 'day'),
  )
})
