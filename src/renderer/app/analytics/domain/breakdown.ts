import { noProject, notPasted, placeLabel } from '@/analytics/domain/rows'
import type { PlaceKind, UsageRow } from '@/analytics/domain/rows'
import { medianLatency, shownTotal, totals } from '@/analytics/domain/totals'
import type { Metric, Totals } from '@/analytics/domain/totals'

export type ModelRow = { id: string; totals: Totals; latency: number | null }

export function modelBreakdown(rows: UsageRow[]): ModelRow[] {
  const groups = new Map<string, UsageRow[]>()

  for (const row of rows) {
    const group = groups.get(row.model)

    if (group) group.push(row)
    else groups.set(row.model, [row])
  }

  return Array.from(groups, ([id, group]) => ({
    id,
    totals: totals(group),
    latency: medianLatency(group),
  }))
}

/** Most of the metric first, and the models without it last. */
export function rankModels(models: ModelRow[], metric: Metric): ModelRow[] {
  const value = (model: ModelRow) => shownTotal(model.totals, metric) ?? -1

  return models.toSorted(
    (a, b) =>
      value(b) - value(a) || b.totals.requests - a.totals.requests || a.id.localeCompare(b.id),
  )
}

export type PlaceRow = {
  id: string
  label: string
  /** Not an app or a project, such as Not pasted. */
  none: boolean
  words: number
  dictations: number
}

/** Each session counts once, with its latest transcription. Requests without one are left out. */
export function placeBreakdown(rows: UsageRow[], kind: PlaceKind): PlaceRow[] {
  const sessions = new Map<string, UsageRow>()

  for (const row of rows) {
    if (row.sessionId === null) continue

    const previous = sessions.get(row.sessionId)

    if (
      !previous ||
      (row.kind === 'transcription' &&
        (previous.kind !== 'transcription' ||
          row.at > previous.at ||
          (row.at === previous.at && row.id > previous.id)))
    )
      sessions.set(row.sessionId, row)
  }

  const groups = new Map<string, PlaceRow>()

  for (const row of sessions.values()) {
    const id = row[kind]

    const group = groups.get(id) ?? {
      id,
      label: placeLabel(kind, row),
      none: id === notPasted || id === noProject,
      words: 0,
      dictations: 0,
    }

    group.dictations++
    group.words += row.kind === 'transcription' ? (row.words ?? 0) : 0
    groups.set(id, group)
  }

  return Array.from(groups.values()).sort(
    (a, b) =>
      Number(a.none) - Number(b.none) || b.words - a.words || a.label.localeCompare(b.label),
  )
}
