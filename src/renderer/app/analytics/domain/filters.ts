import type { UsageRow } from '@/analytics/domain/rows'

export const numberKeys = ['cost', 'audio', 'latency', 'words'] as const

export type NumberKey = (typeof numberKeys)[number]

/** Both ends belong to the range. An open end is Infinity. */
export type NumberRange = [low: number, high: number]

export const numberOf: Record<NumberKey, (row: UsageRow) => number | null> = {
  cost: (row) => row.costUsd,
  audio: (row) => row.audioSeconds,
  latency: (row) => row.elapsedMs,
  words: (row) => row.words,
}

export type UsageFilters = {
  kind: 'all' | 'transcription' | 'cleanup'
  costAvailability: 'all' | 'known' | 'unknown'
  models: string[]
  apps: string[]
  projects: string[]
  ranges: Partial<Record<NumberKey, NumberRange>>
}

export type ListFilter = 'models' | 'apps' | 'projects'

const listValue: Record<ListFilter, (row: UsageRow) => string> = {
  models: (row) => row.model,
  apps: (row) => row.app,
  projects: (row) => row.project,
}

export const emptyFilters = (): UsageFilters => ({
  kind: 'all',
  costAvailability: 'all',
  models: [],
  apps: [],
  projects: [],
  ranges: {},
})

// A request without the value is never inside a range.
function inRange(value: number | null, range: NumberRange | undefined): boolean {
  return !range || (value !== null && value >= range[0] && value <= range[1])
}

export function filterRequests(rows: UsageRow[], filters: UsageFilters): UsageRow[] {
  if (!filterCount(filters)) return rows

  return rows.filter(
    (row) =>
      (filters.kind === 'all' || row.kind === filters.kind) &&
      (filters.costAvailability === 'all' ||
        (filters.costAvailability === 'known') === (row.costUsd !== null)) &&
      (!filters.models.length || filters.models.includes(row.model)) &&
      (!filters.apps.length || filters.apps.includes(row.app)) &&
      (!filters.projects.length || filters.projects.includes(row.project)) &&
      numberKeys.every((key) => inRange(numberOf[key](row), filters.ranges[key])),
  )
}

export function filterCount(filters: UsageFilters): number {
  return (
    Number(filters.kind !== 'all') +
    Number(filters.costAvailability !== 'all') +
    filters.models.length +
    filters.apps.length +
    filters.projects.length +
    Object.keys(filters.ranges).length
  )
}

export function toggleFilter(filters: UsageFilters, key: ListFilter, value: string): UsageFilters {
  const list = filters[key]

  return {
    ...filters,
    [key]: list.includes(value) ? list.filter((item) => item !== value) : [...list, value],
  }
}

/** Null removes the range. */
export function withRange(
  filters: UsageFilters,
  key: NumberKey,
  range: NumberRange | null,
): UsageFilters {
  const ranges = { ...filters.ranges }

  if (range) ranges[key] = range
  else delete ranges[key]

  return { ...filters, ranges }
}

/** Counts per value in the rows, most used first. The chosen values stay even without rows. */
export function listCounts(
  rows: UsageRow[],
  key: ListFilter,
  chosen: string[],
): [value: string, count: number][] {
  const counts = new Map<string, number>()

  for (const row of rows) {
    const value = listValue[key](row)

    counts.set(value, (counts.get(value) ?? 0) + 1)
  }

  for (const value of chosen) if (!counts.has(value)) counts.set(value, 0)

  return [...counts].sort((a, b) => b[1] - a[1])
}

/** A round top for a slider that holds every value. */
export function niceTop(max: number): number {
  const power = 10 ** Math.floor(Math.log10(max || 1))
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((item) => item * power >= max) ?? 10

  return Number((step * power).toPrecision(6))
}

export function histogram(values: number[], top: number, size: number): number[] {
  const bins = new Array<number>(size).fill(0)

  for (const value of values) {
    const index = Math.min(size - 1, Math.floor((value / top) * size))

    bins[index] = (bins[index] ?? 0) + 1
  }

  return bins
}
