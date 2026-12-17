import { addDays, addMonths, differenceInCalendarDays } from 'date-fns'
import { dateFormat, day, shortDay as monthDay } from '@shared/lib/format'

// Calendar days are 'YYYY-MM-DD' strings in local time. They compare with < and >.

export function dateInput(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export const currentDay = (): string => dateInput(new Date())

export function localDate(value: string): Date {
  const [year = NaN, month = NaN, day = NaN] = value.split('-').map(Number)

  return new Date(year, month - 1, day)
}

export function nextDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1)
}

export const addDay = (day: string, count: number): string =>
  dateInput(addDays(localDate(day), count))

export const dayCount = (from: string, to: string): number =>
  differenceInCalendarDays(localDate(to), localDate(from)) + 1

export type Period = 'day' | 'week' | 'month'

export function startOfPeriod(date: Date, period: Period): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate())

  if (period === 'week') result.setDate(result.getDate() - ((result.getDay() + 6) % 7))
  if (period === 'month') result.setDate(1)

  return result
}

export function nextPeriod(date: Date, period: Period): Date {
  return period === 'month' ? addMonths(date, 1) : addDays(date, period === 'week' ? 7 : 1)
}

export const presets = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: 'month', label: 'This month' },
  { value: 'all', label: 'All time' },
] as const

export type DatePreset = (typeof presets)[number]['value']
export type Days = { from: string; to: string }
export type DateRange = { preset: DatePreset } | ({ preset: 'custom' } & Days)

/** `first` is the day of the first request, which starts All time. */
export function resolveRange(range: DateRange, first: string | null, today: string): Days {
  if (range.preset === 'custom') return { from: range.from, to: range.to }
  if (range.preset === 'all') return { from: first && first < today ? first : today, to: today }

  if (range.preset === 'month')
    return { from: dateInput(startOfPeriod(localDate(today), 'month')), to: today }

  return { from: addDay(today, 1 - Number.parseInt(range.preset, 10)), to: today }
}

/** The days of the same length just before. */
export const previousDays = ({ from, to }: Days): Days => ({
  from: addDay(from, -dayCount(from, to)),
  to: addDay(from, -1),
})

export const shortDay = (value: string): string => monthDay(localDate(value))
export const longDay = (value: string): string => day(localDate(value))

export function daysLabel({ from, to }: Days): string {
  if (from === to) return longDay(from)

  return `${from.slice(0, 4) === to.slice(0, 4) ? shortDay(from) : longDay(from)} – ${longDay(to)}`
}

export const rangeLabel = (range: DateRange): string =>
  range.preset === 'custom'
    ? daysLabel(range)
    : (presets.find((preset) => preset.value === range.preset)?.label ?? '')

const monthName = dateFormat({ month: 'long' })

const months = Array.from({ length: 12 }, (_, month) =>
  monthName(new Date(2024, month, 1)).toLowerCase(),
)

/** Reads what people type: 2026-11-30, 11/30/2026, Nov 30, 2026 and Nov 30. */
export function readDay(text: string, today: string): string | null {
  const value = text.trim()
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value)
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value)
  const named = /^([a-z]{3,9})\.? (\d{1,2})(?:,? (\d{4}))?$/i.exec(value)
  let parts: (string | undefined)[]

  if (iso) parts = [iso[1], iso[2], iso[3]]
  else if (slash) parts = [slash[3], slash[1], slash[2]]
  else if (named) {
    const name = (named[1] ?? '').toLowerCase()
    const month = months.findIndex((item) => item.startsWith(name))

    if (month < 0) return null

    parts = [named[3] ?? today.slice(0, 4), String(month + 1), named[2]]
  } else return null

  const [year = '', month = '', date = ''] = parts
  const day = `${year}-${month.padStart(2, '0')}-${date.padStart(2, '0')}`

  // The round trip refuses Feb 31.
  return dateInput(localDate(day)) === day ? day : null
}
