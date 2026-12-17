import { dateFormat, shortDay as monthDay } from '@shared/lib/format'
import {
  addDay,
  dateInput,
  daysLabel,
  localDate,
  nextDay,
  nextPeriod,
  shortDay,
  startOfPeriod,
} from '@/analytics/domain/dates'
import type { Days } from '@/analytics/domain/dates'
import type { UsageRow } from '@/analytics/domain/rows'
import { totals } from '@/analytics/domain/totals'
import type { Metric, Totals } from '@/analytics/domain/totals'

export type Unit = 'hour' | 'day' | 'week' | 'month'

export type TimelineBucket = Days & {
  key: string
  label: string
  tick: string
  /** False for the hours after midnight. */
  startsDay: boolean
  totals: Totals
}

/** The units that give a readable number of bars. */
export function unitsFor(days: number): Unit[] {
  const fits: Record<Unit, boolean> = {
    hour: days <= 7,
    day: days >= 2 && days <= 186,
    week: days >= 15,
    month: days >= 60,
  }

  return (['hour', 'day', 'week', 'month'] as const).filter((unit) => fits[unit])
}

export const autoUnit = (days: number): Unit =>
  days <= 3 ? 'hour' : days <= 92 ? 'day' : days <= 400 ? 'week' : 'month'

function groupBy<T>(rows: UsageRow[], key: (row: UsageRow) => T): Map<T, UsageRow[]> {
  const groups = new Map<T, UsageRow[]>()

  for (const row of rows) {
    const id = key(row)
    const group = groups.get(id)

    if (group) group.push(row)
    else groups.set(id, [row])
  }

  return groups
}

const hourMs = 3_600_000
const hourName = dateFormat({ hour: 'numeric' })
const weekdayDay = dateFormat({ weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
const monthYear = dateFormat({ month: 'long', year: 'numeric' })
const shortMonth = dateFormat({ month: 'short' })

// Steps in real time, so a day with a clock change has 23 or 25 bars and no request is lost. It stops
// at now, or at a request from a clock that was ahead.
function hours(rows: UsageRow[], { from, to }: Days, now: Date): TimelineBucket[] {
  const start = localDate(from).getTime()
  const last = rows.reduce((latest, row) => Math.max(latest, row.at), now.getTime())
  const until = Math.min(nextDay(localDate(to)).getTime(), last + 1)
  const groups = groupBy(rows, (row) => Math.floor((row.at - start) / hourMs))
  const buckets: TimelineBucket[] = []

  for (let time = start, index = 0; time < until; time += hourMs, index++) {
    const day = dateInput(new Date(time))
    const startsDay = new Date(time).getHours() === 0

    buckets.push({
      key: String(time),
      from: day,
      to: day,
      label: `${shortDay(day)}, ${hourName(time)} to ${hourName(time + hourMs)}`,
      tick: startsDay ? shortDay(day) : hourName(time),
      startsDay,
      totals: totals(groups.get(index) ?? []),
    })
  }

  return buckets
}

/** One bucket per unit, with the empty ones. The rows must be inside the days. */
export function timeline(
  rows: UsageRow[],
  days: Days,
  unit: Unit,
  now = new Date(),
): TimelineBucket[] {
  if (unit === 'hour') return hours(rows, days, now)

  const starts = new Map<string, string>()

  const groups = groupBy(rows, (row) => {
    const start = starts.get(row.day) ?? dateInput(startOfPeriod(localDate(row.day), unit))

    starts.set(row.day, start)

    return start
  })

  const buckets: TimelineBucket[] = []

  for (
    let date = startOfPeriod(localDate(days.from), unit);
    dateInput(date) <= days.to;
    date = nextPeriod(date, unit)
  ) {
    const from = dateInput(date)
    const to = addDay(dateInput(nextPeriod(date, unit)), -1)

    buckets.push({
      key: from,
      from,
      to,
      label:
        unit === 'day'
          ? weekdayDay(date)
          : unit === 'month'
            ? monthYear(date)
            : daysLabel({ from, to }),
      tick: unit === 'month' ? shortMonth(date) : monthDay(date),
      startsDay: true,
      totals: totals(groups.get(from) ?? []),
    })
  }

  return buckets
}

/** Adds neighbours up until at most `size` points are left. */
export function sparkline(buckets: TimelineBucket[], metric: Metric, size = 24): number[] {
  const step = Math.max(1, Math.ceil(buckets.length / size))

  return Array.from({ length: Math.ceil(buckets.length / step) }, (_, index) =>
    buckets
      .slice(index * step, (index + 1) * step)
      .reduce((sum, bucket) => sum + (bucket.totals[metric] ?? 0), 0),
  )
}

function niceStep(raw: number, integer: boolean): number {
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = ([1, 2, 2.5, 5, 10].find((item) => item * power >= raw - 1e-12) ?? 10) * power

  return integer ? Math.max(1, Math.ceil(step)) : step
}

/** Round tick values from 0. Audio under a minute is stepped in seconds. */
export function ticksFor(max: number, metric: Metric): number[] {
  if (!max) return [0]

  const seconds = metric === 'minutes' && max < 1
  const scale = seconds ? 60 : 1
  const integer = seconds || metric === 'words' || metric === 'requests'
  const step = niceStep((max * scale) / 3, integer)
  const ticks: number[] = []

  for (let value = 0; value < max * scale + step * 0.999; value += step)
    ticks.push(Number((value / scale).toPrecision(12)))

  return ticks
}

/** The keys of the buckets that get a label when `slots` labels fit. */
export function labelledBuckets(buckets: TimelineBucket[], unit: Unit, slots: number): string[] {
  const count = buckets.length

  if (unit !== 'hour') {
    const every = Math.ceil(count / slots)

    // Counted from the right, so the newest bar always has its label.
    return buckets.flatMap((bucket, index) => ((count - 1 - index) % every ? [] : [bucket.key]))
  }

  const days = count / 24

  const every =
    [3, 6, 12, 24].find((size) => (24 / size) * days <= slots) ?? 24 * Math.ceil(days / slots)

  return buckets.flatMap((bucket, index) => (index % every ? [] : [bucket.key]))
}
