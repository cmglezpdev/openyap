import { localDate, nextDay } from '@/analytics/domain/dates'
import type { UsageFilters } from '@/analytics/domain/types'
import type { UsageRecord } from '@shared/usage'

export function emptyFilters(): UsageFilters {
  return { from: '', to: '', kind: 'all', models: [], costAvailability: 'all' }
}

export function filterErrors(filters: UsageFilters): string[] {
  return filters.from && filters.to && filters.from > filters.to
    ? ['The start date must be on or before the end date.']
    : []
}

export function filterRequests<T extends UsageRecord>(requests: T[], filters: UsageFilters): T[] {
  if (filterErrors(filters).length) return []

  const from = filters.from ? localDate(filters.from).getTime() : -Infinity
  const to = filters.to ? nextDay(localDate(filters.to)).getTime() : Infinity

  return requests.filter((row) => {
    const timestamp = new Date(row.createdAt).getTime()

    return (
      timestamp >= from &&
      timestamp < to &&
      (filters.kind === 'all' || row.kind === filters.kind) &&
      (!filters.models.length || filters.models.includes(row.model)) &&
      (filters.costAvailability === 'all' ||
        (filters.costAvailability === 'known' ? row.costUsd !== null : row.costUsd === null))
    )
  })
}

export function activeFilterLabels(filters: UsageFilters): string[] {
  return [
    ...(filters.from || filters.to
      ? [`${filters.from || 'Start'} → ${filters.to || 'Today'}`]
      : []),
    ...(filters.kind === 'all'
      ? []
      : [filters.kind === 'transcription' ? 'Transcription' : 'Cleanup']),
    ...(filters.models.length ? [`${filters.models.length} model(s)`] : []),
    ...(filters.costAvailability === 'all'
      ? []
      : [filters.costAvailability === 'known' ? 'With cost' : 'Without cost']),
  ]
}
