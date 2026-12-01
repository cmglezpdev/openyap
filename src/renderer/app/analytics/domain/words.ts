import type { UsageRecord, UsageEntry } from '@shared/usage'
import type { Granularity, UsageFilters } from '@/analytics/domain/types'
import { timeline } from '@/analytics/domain/analytics'
import type { TimelinePoint } from '@/analytics/domain/analytics.types'
import { dateInput, startOfPeriod } from '@/analytics/domain/dates'

export function wordsSeries(
  requests: UsageRecord[],
  filters: UsageFilters,
  granularity: Granularity,
): TimelinePoint[] {
  const totals = new Map<string, number>()

  for (const row of requests) {
    if (row.kind !== 'transcription') continue

    const period = dateInput(startOfPeriod(new Date(row.createdAt), granularity))

    totals.set(period, (totals.get(period) ?? 0) + (row.words ?? 0))
  }

  return timeline(requests, filters, granularity).map((bucket) => ({
    period: bucket.date,
    end: bucket.end,
    missingCosts: 0,
    missingDurations: 0,
    value: totals.get(bucket.date) ?? 0,
    series: 'Words',
  }))
}

export function targetBreakdown(entries: UsageEntry[], by: 'app' | 'project') {
  const sessions = new Map<string, UsageEntry>()

  for (const entry of entries) {
    if (entry.sessionId === null) continue

    const previous = sessions.get(entry.sessionId)

    if (
      !previous ||
      (entry.kind === 'transcription' &&
        (previous.kind !== 'transcription' ||
          entry.createdAt > previous.createdAt ||
          (entry.createdAt === previous.createdAt && entry.id > previous.id)))
    )
      sessions.set(entry.sessionId, entry)
  }

  const groups = new Map<string, { label: string; words: number; dictations: number }>()

  for (const entry of sessions.values()) {
    const target = entry.target

    const key =
      target === null
        ? 'not-pasted'
        : by === 'app'
          ? `app:${target.bundleId}`
          : `project:${target.project ?? ''}`

    const label =
      target === null
        ? 'Not pasted'
        : by === 'app'
          ? target.appName
          : (target.project ?? 'No project')

    const group = groups.get(key) ?? { label, words: 0, dictations: 0 }

    group.dictations++
    group.words += entry.kind === 'transcription' ? (entry.words ?? 0) : 0
    groups.set(key, group)
  }

  return Array.from(groups.values()).sort(
    (a, b) => b.words - a.words || a.label.localeCompare(b.label),
  )
}
