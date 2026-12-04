import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  activityStreaks,
  calendarSummary,
  calendarWeeks,
  dailyTotals,
  levels,
} from '@/analytics/domain/activity'
import { addDay } from '@/analytics/domain/dates'
import { on, rowsOf, session } from '@/analytics/domain/rows.fixture'

afterEach(() => vi.unstubAllEnvs())

describe('all-history streaks', () => {
  it('deduplicates local transcription days and ignores cleanup-only days', () => {
    const rows = rowsOf(
      on('2026-09-29'),
      on('2026-09-30'),
      on('2026-10-01'),
      on('2026-10-01'),
      on('2026-10-03'),
      { ...on('2026-10-04'), kind: 'cleanup' },
    )

    expect(activityStreaks(rows, '2026-10-04')).toEqual({ current: 0, longest: 3 })
    expect(activityStreaks(rows, '2026-10-05')).toEqual({ current: 0, longest: 3 })
    expect(activityStreaks([], '2026-10-04')).toEqual({ current: 0, longest: 0 })
  })

  it('requires a streak ending today across DST calendar boundaries', () => {
    vi.stubEnv('TZ', 'America/New_York')
    expect(new Date(2026, 2, 8).getTimezoneOffset()).toBe(300)
    expect(new Date(2026, 2, 9).getTimezoneOffset()).toBe(240)

    const rows = rowsOf(...['2026-03-07', '2026-03-08', '2026-03-09'].map(on))

    expect(activityStreaks(rows, '2026-03-09')).toEqual({ current: 3, longest: 3 })
    expect(activityStreaks(rows, '2026-03-10')).toEqual({ current: 0, longest: 3 })
  })

  it('ignores days after today, such as rows from a wrong clock', () => {
    const rows = rowsOf(...['2026-10-01', '2026-10-02', '2026-10-03'].map(on))

    expect(activityStreaks(rows, '2026-10-02')).toEqual({ current: 2, longest: 2 })
  })
})

describe('activity calendar', () => {
  it('holds 53 whole weeks from Monday that end with the week of today', () => {
    const { weeks } = calendarWeeks('2026-12-01')

    expect(weeks).toHaveLength(53)
    expect(weeks.every((week) => week.length === 7)).toBe(true)
    expect(weeks[0]?.[0]).toBe('2025-12-01')
    expect(weeks.at(-1)).toContain('2026-12-01')
    expect(weeks.at(-1)?.at(-1)).toBe('2026-12-06')

    const days = weeks.flat()

    expect(days.every((day, index) => !index || day === addDay(days[index - 1] ?? '', 1))).toBe(
      true,
    )
  })

  it('names the months where a label fits', () => {
    const { months } = calendarWeeks('2026-12-01')

    expect(months.map((month) => month.label).join(' ')).toBe(
      'Dec Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov',
    )

    expect(
      months.every(({ week }, index) => !index || week - (months[index - 1]?.week ?? 0) >= 3),
    ).toBe(true)
  })

  it('adds up transcriptions per local day and leaves out cleanups and older days', () => {
    const days = dailyTotals(
      rowsOf(
        on('2026-10-01'),
        { ...on('2026-10-01'), words: 5, sessionId: session(2) },
        { ...on('2026-10-02'), kind: 'cleanup' },
        on('2026-09-01'),
      ),
      '2026-09-15',
    )

    expect([...days.keys()]).toEqual(['2026-10-01'])
    expect(days.get('2026-10-01')).toMatchObject({ words: 7, dictations: 2, minutes: 2 })

    expect(calendarSummary(days, 'words')).toEqual({
      total: 7,
      best: { day: '2026-10-01', value: 7 },
      active: 1,
    })
  })

  it('has no best day without a value', () => {
    expect(calendarSummary(dailyTotals([], '2026-01-01'), 'words')).toEqual({
      total: 0,
      best: null,
      active: 0,
    })

    const unknown = dailyTotals(rowsOf({ words: null }), '2026-01-01')

    expect(calendarSummary(unknown, 'words')).toEqual({ total: 0, best: null, active: 1 })
  })

  it('shades by shares of the best day with few days, and by quartiles with many', () => {
    const few = dailyTotals(
      rowsOf(
        { ...on('2026-10-01'), words: 10 },
        { ...on('2026-10-02'), words: 100 },
        { ...on('2026-10-03'), words: 60 },
      ),
      '2026-01-01',
    )

    const shade = levels(few, 'words')

    expect([0, 10, 60, 100].map(shade)).toEqual([0, 1, 3, 4])

    const many = dailyTotals(
      rowsOf(
        ...Array.from({ length: 12 }, (_, index) => ({
          ...on(`2026-10-${String(index + 1).padStart(2, '0')}`),
          words: index === 11 ? 10_000 : index + 1,
        })),
      ),
      '2026-01-01',
    )

    // The one long day does not push all the others to the palest shade.
    expect([1, 5, 8, 10_000].map(levels(many, 'words'))).toEqual([1, 2, 3, 4])
  })
})
