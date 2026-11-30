export type { UsageRecord, UsageEntry } from '@shared/usage'
export type Granularity = 'day' | 'week' | 'month' | 'year'
export type Metric = 'requests' | 'cost' | 'minutes'

export type NumberFilter = {
  operator: 'between' | 'gt' | 'lt'
  min: string
  max: string
}

export type UsageFilters = {
  from: string
  to: string
  kind: 'all' | 'transcription' | 'cleanup'
  models: string[]
  query: string
  identifier: string
  costAvailability: 'all' | 'known' | 'unknown'
  cost: NumberFilter
  audio: NumberFilter
  elapsed: NumberFilter
}
