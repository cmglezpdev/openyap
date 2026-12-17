import { format } from 'date-fns'
import { money } from '@/lib/money'
import type { CalendarMetric } from '@/analytics/domain/activity'
import type { NumberKey, NumberRange } from '@/analytics/domain/filters'
import type { Metric } from '@/analytics/domain/totals'

const formatter = (options?: Intl.NumberFormatOptions) => {
  const numbers = new Intl.NumberFormat('en-US', options)

  return (value: number): string => numbers.format(value)
}

export const integer = formatter({ maximumFractionDigits: 0 })

const compact = formatter({ notation: 'compact', maximumFractionDigits: 1 })

const fixed = (value: number, digits: number): string =>
  value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })

export const plural = (value: number, noun: string): string =>
  `${integer(value)} ${noun}${Math.round(value) === 1 ? '' : 's'}`

export const percent = (value: number): string => `${Math.round(value * 100)}%`

export const moneyExact = (value: number | null): string =>
  value === null ? 'Not recorded' : `$${fixed(value, 8).replace(/0{1,6}$/, '')}`

export const latency = (value: number): string =>
  value < 1000 ? `${Math.round(value)} ms` : `${fixed(value / 1000, 2)} s`

export function minutes(value: number): string {
  if (value < 1) return `${Math.round(value * 60)} s`
  if (value < 60) return `${fixed(value, 1)} min`

  const total = Math.round(value)

  return `${integer(Math.floor(total / 60))} h ${String(total % 60).padStart(2, '0')} min`
}

export function clock(seconds: number): string {
  const total = Math.round(seconds)

  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

export const timeOfDay = (at: number): string => format(at, 'h:mm a')
export const exactTime = (at: number): string => format(at, 'MMM d, yyyy, h:mm:ss a')
export const fullDay = (date: Date): string => format(date, 'EEEE, MMMM d, yyyy')

/** A number in parts. A unit is small and quiet, and a rest is only quiet. */
export type FigurePart = { text: string; role?: 'unit' | 'rest' }

export const plain = (value: number): FigurePart[] => [{ text: integer(value) }]

// "15.7 min" and "2 h 05 min" alternate numbers and units.
const measured = (text: string): FigurePart[] =>
  text
    .split(' ')
    .map((part, index): FigurePart => (index % 2 ? { text: part, role: 'unit' } : { text: part }))

export const latencyParts = (value: number): FigurePart[] => measured(latency(value))
export const daysParts = (value: number): FigurePart[] => measured(plural(value, 'day'))

// The digits after the cents step back, so the amount reads as 16 cents and not as a serial number.
function moneyParts(value: number): FigurePart[] {
  const text = money(value)

  return value >= 0.01 && value < 1
    ? [{ text: text.slice(0, 5) }, { text: text.slice(5), role: 'rest' }]
    : [{ text }]
}

const decimals = (value: number): number =>
  (value.toFixed(6).replace(/0+$/, '').split('.')[1] ?? '').length

type MetricFormat = {
  label: string
  text: (value: number) => string
  short: (value: number) => string
  /** All ticks get the decimals of the finest one. */
  axis: (value: number, step: number) => string
  parts: (value: number) => FigurePart[]
}

export const metricFormat: Record<Metric, MetricFormat> = {
  words: {
    label: 'Words',
    text: (value) => plural(value, 'word'),
    short: integer,
    axis: compact,
    parts: plain,
  },
  minutes: {
    label: 'Audio',
    text: minutes,
    short: minutes,
    axis: (value) =>
      value === 0 ? '0' : value < 1 ? `${Math.round(value * 60)}s` : `${Number(value.toFixed(1))}m`,
    parts: (value) => measured(minutes(value)),
  },
  requests: {
    label: 'Requests',
    text: (value) => plural(value, 'request'),
    short: integer,
    axis: compact,
    parts: plain,
  },
  cost: {
    label: 'Cost',
    text: money,
    short: money,
    axis: (value, step) =>
      value === 0 ? '$0' : `$${value.toFixed(step >= 1 ? 0 : Math.max(2, decimals(step)))}`,
    parts: moneyParts,
  },
}

export const calendarFormat: Record<
  CalendarMetric,
  { label: string; text: (value: number) => string; short: (value: number) => string }
> = {
  words: { label: 'Words', text: (value) => plural(value, 'word'), short: integer },
  dictations: {
    label: 'Dictations',
    text: (value) => plural(value, 'dictation'),
    short: integer,
  },
  minutes: { label: 'Minutes', text: minutes, short: minutes },
}

const roundTo = (value: number, digits: number): number => Number(value.toFixed(digits))

/** The value as its label shows it, so a range filters what it reads. */
export const numberFormat: Record<
  NumberKey,
  { label: string; text: (value: number) => string; snap: (value: number) => number }
> = {
  cost: {
    label: 'Cost',
    text: (value) => (value === 0 ? '$0' : money(value)),
    snap: (value) =>
      value >= 1
        ? roundTo(value, 2)
        : value >= 0.001
          ? roundTo(value, 4)
          : value > 0
            ? roundTo(value, Math.min(8, 1 - Math.floor(Math.log10(value))))
            : 0,
  },
  audio: { label: 'Audio length', text: (value) => `${Math.round(value)} s`, snap: Math.round },
  latency: {
    label: 'Latency',
    text: latency,
    snap: (value) => (value < 1000 ? Math.round(value) : Math.round(value / 10) * 10),
  },
  words: { label: 'Words', text: integer, snap: Math.round },
}

export function numberRangeText(key: NumberKey, [low, high]: NumberRange): string {
  const { text } = numberFormat[key]

  if (high === Infinity) return `from ${text(low)}`
  if (low <= 0) return `up to ${text(high)}`

  return `${text(low)} to ${text(high)}`
}
