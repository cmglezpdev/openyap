import { dateFormat } from '@shared/lib/format'
import { addDay, dateInput, localDate, startOfPeriod } from '@/analytics/domain/dates'
import type { UsageRow } from '@/analytics/domain/rows'
import { totals } from '@/analytics/domain/totals'
import type { Totals } from '@/analytics/domain/totals'

const shortMonth = dateFormat({ month: 'short' })

/** Runs of local days with a transcription, over all history. The current run must end today. */
export function activityStreaks(rows: UsageRow[], today: string) {
  const days = [
    ...new Set(
      rows.filter((row) => row.kind === 'transcription' && row.day <= today).map((row) => row.day),
    ),
  ].sort()

  let longest = 0
  let run = 0
  let last: string | undefined

  for (const day of days) {
    run = last !== undefined && addDay(last, 1) === day ? run + 1 : 1
    longest = Math.max(longest, run)
    last = day
  }

  return { current: last === today ? run : 0, longest }
}

export type CalendarMetric = 'words' | 'dictations' | 'minutes'

const weekCount = 53

export type CalendarWeeks = {
  weeks: string[][]
  /** The weeks that carry the name of a month. */
  months: { week: number; label: string }[]
}

/** 53 weeks from Monday to Sunday, up to the week of today. */
export function calendarWeeks(today: string): CalendarWeeks {
  const start = addDay(dateInput(startOfPeriod(localDate(today), 'week')), -7 * (weekCount - 1))

  const weeks = Array.from({ length: weekCount }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => addDay(start, week * 7 + day)),
  )

  const months: CalendarWeeks['months'] = []
  let shown = ''
  let column = -9

  for (const [week, [monday = '']] of weeks.entries()) {
    if (monday.slice(0, 7) === shown) continue

    shown = monday.slice(0, 7)
    // A label needs 3 columns, and one at the edge would be cut.
    if (week - column < 3 || week > weekCount - 2) continue
    // The first column often holds the end of a month.
    if (week === 0 && Number(monday.slice(8)) > 14) continue

    column = week
    months.push({ week, label: shortMonth(localDate(monday)) })
  }

  return { weeks, months }
}

export type DayTotals = Map<string, Totals>

/** The totals of every day with a transcription, from `first` on. */
export function dailyTotals(rows: UsageRow[], first: string): DayTotals {
  const groups = new Map<string, UsageRow[]>()

  for (const row of rows) {
    if (row.kind !== 'transcription' || row.day < first) continue

    const group = groups.get(row.day)

    if (group) group.push(row)
    else groups.set(row.day, [row])
  }

  return new Map(Array.from(groups, ([day, group]) => [day, totals(group)]))
}

/**
 * The shade of a value, from 0 for nothing to 4. Quartiles, so that one long day does not make a
 * whole year pale. With few days, plain shares of the best one.
 */
export function levels(days: DayTotals, metric: CalendarMetric): (value: number) => number {
  const values = [...days.values()].flatMap((day) => day[metric] || []).sort((a, b) => a - b)
  const max = values.at(-1) ?? 1

  const limits = [0.25, 0.5, 0.75].map((share) =>
    values.length > 8 ? (values[Math.floor(share * (values.length - 1))] ?? 0) : share * max,
  )

  return (value) => (value ? 1 + limits.filter((limit) => value > limit).length : 0)
}

export function calendarSummary(days: DayTotals, metric: CalendarMetric) {
  let total = 0
  let best: { day: string; value: number } | null = null

  for (const [day, value] of days) {
    const amount = value[metric] ?? 0

    total += amount
    if (amount && (!best || amount > best.value || (amount === best.value && day > best.day)))
      best = { day, value: amount }
  }

  return { total, best, active: days.size }
}
