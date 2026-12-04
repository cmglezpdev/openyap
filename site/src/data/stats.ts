import type { Range, Metric } from '../scripts/types'
import { z } from 'zod'
import seed from './stats.json' with { type: 'json' }

const nonnegative = z.number().nonnegative()
const date = z.iso.date()

export const statsSchema = z.object({
  updated: date,
  totals: z.object({
    dictations: nonnegative.int(),
    words: nonnegative.int(),
    audioSeconds: nonnegative,
    costUsd: nonnegative,
    wordsPerMinute: nonnegative,
  }),
  byHourUtc: z.array(nonnegative.int()).length(24),
  models: z.array(
    z.object({
      kind: z.enum(['transcription', 'cleanup']),
      model: z.string(),
      requests: nonnegative.int(),
      avgMs: nonnegative,
      words: nonnegative,
      costUsd: nonnegative,
    }),
  ),
  daily: z
    .array(
      z.object({
        date,
        dictations: nonnegative.int(),
        transcriptions: nonnegative.int(),
        cleanups: nonnegative.int(),
        words: nonnegative.int(),
        audioSeconds: nonnegative,
        costUsd: nonnegative,
        transcribeMs: nonnegative.nullable(),
        cleanupMs: nonnegative.nullable(),
      }),
    )
    .min(1),
})

export type Stats = z.infer<typeof statsSchema>
export const stats = statsSchema.parse(seed)

export type Totals = {
  words: number
  dictations: number
  minutes: number
  cost: number
  requests: number
  speech: number
  cleanup: number
}

export type Day = Totals & { key: string; date: Date; ms: number }

type Bucket = { key: string; tick: string; label: string; totals: Totals }

type MetricFormat = {
  label: string
  icon: string
  text: (v: number) => string
  short: (v: number) => string
  axis: (v: number, step: number) => string
  html: (v: number) => string
  int?: boolean
}

const RAW = stats

export const fmt = {
  int: (v: number) => Math.round(v).toLocaleString('en-US'),
  fixed: (v: number, d: number) =>
    v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }),
  compact: (v: number) =>
    new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v),
  money(v: number) {
    if (v === 0) return '$0.00'
    if (v >= 1) return '$' + fmt.fixed(v, 2)
    if (v >= 0.001) return '$' + fmt.fixed(v, 4)

    return '$' + fmt.fixed(v, Math.min(8, 1 - Math.floor(Math.log10(v))))
  },
  minutes(v: number) {
    if (v < 1) return Math.round(v * 60) + ' s'
    if (v < 60) return fmt.fixed(v, 1) + ' min'

    const t = Math.round(v)

    return fmt.int(Math.floor(t / 60)) + ' h ' + String(t % 60).padStart(2, '0') + ' min'
  },
  clock(s: number) {
    const t = Math.round(s)

    return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0')
  },
  latency: (ms: number) => (ms < 1000 ? Math.round(ms) + ' ms' : fmt.fixed(ms / 1000, 2) + ' s'),
  pct: (v: number) => Math.round(v * 100) + '%',
}

export const MON = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

export const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const dayOf = (s: string) => new Date(s + 'T12:00:00Z')
export const keyOf = (d: Date) => d.toISOString().slice(0, 10)
export const short = (d: Date) => MON[d.getUTCMonth()] + ' ' + d.getUTCDate()

export const DATA = (() => {
  const rows = new Map(RAW.daily.map((r) => [r.date, r]))
  const first = dayOf(RAW.daily[0]?.date || RAW.updated)
  const last = dayOf(RAW.daily.at(-1)?.date || RAW.updated)
  const days: Day[] = []

  for (let d = new Date(first); d <= last; d.setUTCDate(d.getUTCDate() + 1)) {
    const r = rows.get(keyOf(d))

    days.push({
      key: keyOf(d),
      date: new Date(d),
      dictations: r?.dictations || 0,
      words: r?.words || 0,
      minutes: (r?.audioSeconds || 0) / 60,
      cost: r?.costUsd || 0,
      requests: (r?.transcriptions || 0) + (r?.cleanups || 0),
      speech: r?.transcriptions || 0,
      cleanup: r?.cleanups || 0,
      ms: r?.transcribeMs || 0,
    })
  }

  const sum = (list: Day[]) =>
    list.reduce(
      (a, d) => ({
        dictations: a.dictations + d.dictations,
        words: a.words + d.words,
        minutes: a.minutes + d.minutes,
        cost: a.cost + d.cost,
        requests: a.requests + d.requests,
        speech: a.speech + d.speech,
        cleanup: a.cleanup + d.cleanup,
      }),
      { dictations: 0, words: 0, minutes: 0, cost: 0, requests: 0, speech: 0, cleanup: 0 },
    )

  const speech = RAW.models
    .filter((m) => m.kind === 'transcription')
    .reduce((a, m) => a + m.requests, 0)

  const cleanup = RAW.models.filter((m) => m.kind === 'cleanup').reduce((a, m) => a + m.requests, 0)
  const all = sum(days)

  // All time uses the exact totals of the database.
  Object.assign(all, {
    words: RAW.totals.words,
    cost: RAW.totals.costUsd,
    minutes: RAW.totals.audioSeconds / 60,
    dictations: RAW.totals.dictations,
    requests: speech + cleanup,
    speech,
    cleanup,
  })

  let longest = 0,
    run = 0

  for (const d of days) {
    run = d.dictations ? run + 1 : 0
    longest = Math.max(longest, run)
  }

  let current = 0

  for (let i = days.length - 1; i >= 0 && days[i].dictations; i--) current++
  const best = days.reduce((b, d) => (d.words > b.words ? d : b), days[0])

  const ms = days
    .map((d) => d.ms)
    .filter(Boolean)
    .sort((a, b) => a - b)

  return {
    days,
    first,
    last,
    sum,
    all,
    longest,
    current,
    best,
    active: days.filter((d) => d.dictations).length,
    medianMs: ms[Math.floor(ms.length / 2)] || 0,
  }
})()

export function rangeView(range: Range) {
  const { days, sum } = DATA
  const n = range === '7d' ? 7 : range === '30d' ? 30 : days.length
  const list = days.slice(-n)
  const before = range === 'all' ? null : sum(days.slice(-2 * n, -n))
  const totals: Totals = range === 'all' ? { ...DATA.all } : sum(list)

  let buckets: Bucket[], unit: string, units: string[]

  if (range === 'all') {
    unit = 'week'
    units = ['Day', 'Week', 'Month']

    const map = new Map<string, { key: string; date: Date; days: Day[] }>()

    for (const d of list) {
      const m = new Date(d.date)

      m.setUTCDate(m.getUTCDate() - ((m.getUTCDay() + 6) % 7))

      const k = keyOf(m)

      if (!map.has(k)) map.set(k, { key: k, date: m, days: [] })

      map.get(k)?.days.push(d)
    }

    buckets = [...map.values()].map((b) => ({
      key: b.key,
      tick: short(b.date),
      label: 'Week of ' + short(b.date),
      totals: sum(b.days),
    }))
  } else {
    unit = 'day'
    units = range === '7d' ? ['Hour', 'Day'] : ['Day', 'Week']

    buckets = list.map((d) => ({
      key: d.key,
      tick: range === '7d' ? WD[d.date.getUTCDay()] : short(d.date),
      label: WD[d.date.getUTCDay()] + ', ' + short(d.date),
      totals: d,
    }))
  }

  return {
    range,
    list,
    totals,
    before,
    buckets,
    unit,
    units,
    label: { '7d': 'Last 7 days', '30d': 'Last 30 days', all: 'All time' }[range],
  }
}

export const METRIC: Record<Metric, MetricFormat> = {
  words: {
    label: 'Words',
    icon: 'text',
    text: (v) => fmt.int(v) + ' words',
    short: fmt.int,
    axis: (v) => (v === 0 ? '0' : fmt.compact(v)),
    html: (v) => fmt.int(v),
    int: true,
  },
  minutes: {
    label: 'Audio',
    icon: 'speech',
    text: fmt.minutes,
    short: fmt.minutes,
    axis: (v) => (v === 0 ? '0' : Number(v.toFixed(1)) + 'm'),
    html: (v) =>
      fmt
        .minutes(v)
        .split(' ')
        .map((p, i) => (i % 2 ? `<span class="unit">${p}</span>` : (i ? ' ' : '') + p))
        .join(''),
  },
  requests: {
    label: 'Requests',
    icon: 'updown',
    text: (v) => fmt.int(v) + ' requests',
    short: fmt.int,
    axis: (v) => (v === 0 ? '0' : fmt.compact(v)),
    html: (v) => fmt.int(v),
    int: true,
  },
  cost: {
    label: 'Cost',
    icon: 'dollar',
    text: fmt.money,
    short: fmt.money,
    axis: (v, step) =>
      v === 0
        ? '$0'
        : '$' +
          v.toFixed(
            step >= 1 ? 0 : Math.max(2, (String(+step.toFixed(6)).split('.')[1] || '').length),
          ),
    html: (v) => {
      const t = fmt.money(v)

      return v >= 0.01 && v < 1 ? t.slice(0, 5) + `<span class="rest">${t.slice(5)}</span>` : t
    },
  },
}

export function ticksFor(max: number, integer?: boolean) {
  if (!max) return [0]

  const raw = max / 3
  const pow = 10 ** Math.floor(Math.log10(raw))
  let step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? pow * 10

  if (integer) step = Math.max(1, Math.ceil(step))

  const ticks = []

  for (let v = 0; v < max + step * 0.999; v += step) ticks.push(Number(v.toPrecision(12)))

  return ticks
}

export const longDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)

  return `${MON[m - 1]} ${d}, ${y}`
}

export const NUM: Record<
  'words' | 'dictations' | 'hours' | 'cost' | 'wpm',
  [number, (v: number) => string]
> = {
  words: [stats.totals.words, fmt.int],
  dictations: [stats.totals.dictations, fmt.int],
  hours: [stats.totals.audioSeconds / 3600, (v) => fmt.fixed(v, 1)],
  cost: [stats.totals.costUsd, (v) => '$' + fmt.fixed(v, 2)],
  wpm: [stats.totals.wordsPerMinute, fmt.int],
}

const calendarDays = Math.max(1, (dayOf(stats.updated).getTime() - DATA.first.getTime()) / 864e5)
const cents = Math.round((stats.totals.costUsd / calendarDays) * 100)

export const copy = {
  words: NUM.words[1](NUM.words[0]),
  dictations: NUM.dictations[1](NUM.dictations[0]),
  hours: NUM.hours[1](NUM.hours[0]),
  cost: NUM.cost[1](NUM.cost[0]),
  wpm: NUM.wpm[1](NUM.wpm[0]),
  since: longDate(stats.daily[0].date),
  updated: longDate(stats.updated),
  centsPerDay: `${cents} ${cents === 1 ? 'cent' : 'cents'}`,
  analyticsSince: `These are the author's own numbers since ${new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(DATA.first)}.`,
}

export const requestDate = short(dayOf(stats.updated))
