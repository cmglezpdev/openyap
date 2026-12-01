import { describe, expect, it } from 'vitest'
import { dayLabel, exactDate, formatBytes, formatCost, formatDuration, timeLabel } from './format'

const now = new Date(2026, 10, 30, 18, 57, 23).getTime()

describe('History labels', () => {
  it('uses relative minutes today and the clock after an hour', () => {
    expect(timeLabel(now - 20_000, now)).toBe('just now')
    expect(timeLabel(now - 5 * 60_000, now)).toBe('5 minutes ago')
    expect(timeLabel(now - 2 * 3_600_000, now)).toBe('4:57 PM')
    expect(timeLabel(new Date(2026, 10, 29, 10, 15).getTime(), now)).toBe('10:15 AM')
  })

  it('groups by local day and keeps older relative context', () => {
    expect(dayLabel(now, now)).toBe('Today')
    expect(dayLabel(new Date(2026, 10, 29).getTime(), now)).toBe('Yesterday')
    expect(dayLabel(new Date(2026, 10, 28).getTime(), now)).toBe('Saturday')
    expect(dayLabel(now - 21 * 86_400_000, now)).toContain('ago')
    expect(exactDate(now)).toBe('Mon, Nov 30, 2026, 6:57:23 PM')
  })

  it('formats small costs, bytes and durations', () => {
    expect(formatCost(0.001123)).toBe('$0.0011')
    expect(formatCost(0.0123)).toBe('$0.01')
    expect(formatCost(0)).toBe('$0.00')
    expect(formatBytes(1_234_567)).toBe('1.2 MB')
    expect(formatBytes(5890)).toBe('0.006 MB')
    expect(formatDuration(65)).toBe('1:05')
  })
})
