import { dateInput } from '@/analytics/domain/dates'
import type { UsageEntry } from '@shared/usage'

export const notPasted = 'not-pasted'
export const noProject = 'no-project'

/** A request with its local day and its place, so filters and charts never parse a date again. */
export type UsageRow = UsageEntry & { at: number; day: string; app: string; project: string }

export function prepare(entries: readonly UsageEntry[]): UsageRow[] {
  return entries.map((entry) => {
    const date = new Date(entry.createdAt)

    return {
      ...entry,
      at: date.getTime(),
      day: dateInput(date),
      app: entry.target === null ? notPasted : `app:${entry.target.bundleId}`,
      project:
        entry.target === null
          ? notPasted
          : entry.target.project === null
            ? noProject
            : `project:${entry.target.project}`,
    }
  })
}

export type PlaceKind = 'app' | 'project'

/** The name of a place, from one of its requests. */
export function placeLabel(kind: PlaceKind, row: UsageRow): string {
  if (row.target === null) return 'Not pasted'

  return kind === 'app' ? row.target.appName : (row.target.project ?? 'No project')
}
