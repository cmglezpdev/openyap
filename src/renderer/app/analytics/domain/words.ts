import type { UsageRecord, UsageEntry } from '@shared/usage'
import type { UsageFilters } from '@/analytics/domain/types'
import { dailyActivity } from '@/analytics/domain/activity'
import { dateInput } from '@/analytics/domain/dates'

export function wordsPerDay(requests: UsageRecord[], filters: UsageFilters) {
  const totals = new Map<string, number>()

  for (const row of requests) {
    if (row.kind !== 'transcription') continue

    const date = dateInput(new Date(row.createdAt))

    totals.set(date, (totals.get(date) ?? 0) + (row.words ?? 0))
  }

  return dailyActivity(requests, filters).map((day) => ({
    date: day.date,
    words: totals.get(day.date) ?? 0,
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
