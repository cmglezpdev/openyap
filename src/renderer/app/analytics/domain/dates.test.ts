import { describe, expect, it } from 'vitest'
import {
  dateInput,
  dayCount,
  daysLabel,
  localDate,
  previousDays,
  rangeLabel,
  readDay,
  resolveRange,
  startOfPeriod,
} from '@/analytics/domain/dates'

describe('date ranges', () => {
  it('uses calendar days for the presets', () => {
    const today = '2026-10-17'

    expect(resolveRange({ preset: '7d' }, null, today)).toEqual({ from: '2026-10-11', to: today })
    expect(resolveRange({ preset: '30d' }, null, today)).toEqual({ from: '2026-09-18', to: today })

    expect(resolveRange({ preset: 'month' }, null, today)).toEqual({
      from: '2026-10-01',
      to: today,
    })
  })

  it('starts All time at the first request, and at today without one', () => {
    expect(resolveRange({ preset: 'all' }, '2025-02-03', '2026-10-17').from).toBe('2025-02-03')
    expect(resolveRange({ preset: 'all' }, null, '2026-10-17').from).toBe('2026-10-17')
  })

  it('counts both ends and steps back by the same length across a clock change', () => {
    expect(dayCount('2026-03-07', '2026-03-09')).toBe(3)

    expect(previousDays({ from: '2026-03-07', to: '2026-03-09' })).toEqual({
      from: '2026-03-04',
      to: '2026-03-06',
    })
  })

  it('names a range without repeating the year', () => {
    expect(daysLabel({ from: '2026-11-02', to: '2026-12-01' })).toBe('Nov 2 – Dec 1, 2026')
    expect(daysLabel({ from: '2025-12-30', to: '2026-01-02' })).toBe('Dec 30, 2025 – Jan 2, 2026')
    expect(daysLabel({ from: '2026-11-02', to: '2026-11-02' })).toBe('Nov 2, 2026')
    expect(rangeLabel({ preset: '90d' })).toBe('Last 90 days')
  })

  it('starts weeks on Monday, across a year boundary', () => {
    expect(dateInput(startOfPeriod(localDate('2027-01-03'), 'week'))).toBe('2026-12-28')
  })

  it('reads the dates that people type and refuses the rest', () => {
    const read = (text: string) => readDay(text, '2026-12-01')

    expect(read('2026-11-3')).toBe('2026-11-03')
    expect(read('11/30/2026')).toBe('2026-11-30')
    expect(read(' Nov 30, 2026 ')).toBe('2026-11-30')
    expect(read('november 30')).toBe('2026-11-30')
    expect(read('Feb 31, 2026')).toBeNull()
    expect(read('rubbish, 2026')).toBeNull()
    expect(read('')).toBeNull()
  })
})
