import {
  differenceInCalendarDays,
  differenceInMinutes,
  format,
  formatDistanceStrict,
} from 'date-fns'

export function dayLabel(at: number, now: number): string {
  const days = differenceInCalendarDays(now, at)

  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7 && days > 0) return format(at, 'EEEE')

  const distance =
    days >= 14 && days < 30
      ? `${Math.floor(days / 7)} weeks ago`
      : formatDistanceStrict(at, now, { addSuffix: true }).replace(/^1 month/, 'a month')

  return `${format(at, 'MMM d, yyyy')} · ${distance}`
}

export function timeLabel(at: number, now: number): string {
  const minutes = differenceInMinutes(now, at)

  if (differenceInCalendarDays(now, at) === 0 && minutes < 60) {
    if (minutes < 1) return 'just now'

    return formatDistanceStrict(at, now, { unit: 'minute', addSuffix: true })
  }

  return format(at, 'h:mm a')
}

export const dayKey = (at: number): string => format(at, 'yyyy-MM-dd')
export const exactDate = (at: number): string => format(at, 'EEE, MMM d, yyyy, h:mm:ss a')

export const formatBytes = (bytes: number): string =>
  bytes > 0 && bytes < 1_000_000
    ? `${Math.max(1, Math.round(bytes / 1000))} KB`
    : `${(bytes / 1_000_000).toFixed(1)} MB`

export const formatCost = (cost: number): string =>
  `$${cost > 0 && cost < 0.01 ? Number(cost.toPrecision(2)).toString() : cost.toFixed(2)}`

export function formatDuration(seconds: number): string {
  const rounded = Math.round(seconds)

  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`
}

export const countOf = (count: number, noun: string): string =>
  `${count} ${count === 1 ? noun : `${noun}s`}`
