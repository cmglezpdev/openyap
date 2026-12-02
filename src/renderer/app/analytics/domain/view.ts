import { activityStreaks, calendarWeeks, dailyTotals } from '@/analytics/domain/activity'
import { modelBreakdown, placeBreakdown } from '@/analytics/domain/breakdown'
import { dayCount, previousDays, resolveRange } from '@/analytics/domain/dates'
import type { DateRange } from '@/analytics/domain/dates'
import { filterRequests } from '@/analytics/domain/filters'
import type { UsageFilters } from '@/analytics/domain/filters'
import { placeLabel } from '@/analytics/domain/rows'
import type { UsageRow } from '@/analytics/domain/rows'
import { autoUnit, timeline, unitsFor } from '@/analytics/domain/timeline'
import type { Unit } from '@/analytics/domain/timeline'
import { medianLatency, totals } from '@/analytics/domain/totals'

export type ViewQuery = { range: DateRange; filters: UsageFilters; unit: Unit | null }
export type AnalyticsView = ReturnType<typeof analyticsView>

/** Everything the page draws. The rows are newest first. */
export function analyticsView(
  all: UsageRow[],
  { range, filters, unit: wanted }: ViewQuery,
  today: string,
  now = new Date(),
) {
  const first = all.at(-1)?.day ?? null
  const days = resolveRange(range, first, today)
  const within = (row: UsageRow) => row.day >= days.from && row.day <= days.to
  const anyDay = filterRequests(all, filters)
  const rows = anyDay.filter(within)

  // A new user has 3 days inside "Last 30 days". The chart starts at the first request.
  const start = first && first > days.from && first <= days.to ? first : days.from
  const length = dayCount(start, days.to)
  const units = unitsFor(length)
  const unit = wanted && units.includes(wanted) ? wanted : autoUnit(length)
  const before = previousDays(days)
  // A previous period that starts before the first request would compare with nothing.
  const comparable = first !== null && first <= before.from && range.preset !== 'all'
  const { weeks, months } = calendarWeeks(today)
  const apps = new Map<string, string>()
  const projects = new Map<string, string>()

  for (const row of all) {
    if (!apps.has(row.app)) apps.set(row.app, placeLabel('app', row))
    if (!projects.has(row.project)) projects.set(row.project, placeLabel('project', row))
  }

  return {
    all,
    rows,
    inRange: all.filter(within),
    range,
    days,
    today,
    first,
    trimmed: start !== days.from,
    units,
    unit,
    totals: totals(rows),
    latency: medianLatency(rows),
    before,
    previous: comparable
      ? totals(anyDay.filter((row) => row.day >= before.from && row.day <= before.to))
      : null,
    buckets: timeline(rows, { from: start, to: days.to }, unit, now),
    streaks: activityStreaks(all, today),
    weeks,
    months,
    daily: dailyTotals(anyDay, weeks[0]?.[0] ?? today),
    models: modelBreakdown(rows),
    places: { app: placeBreakdown(rows, 'app'), project: placeBreakdown(rows, 'project') },
    /** The names of the places of every request, by id. */
    names: { app: apps, project: projects },
  }
}
