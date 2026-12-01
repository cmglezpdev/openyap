import { z } from 'zod'

export const columnIds = [
  'time',
  'model',
  'kind',
  'app',
  'project',
  'text',
  'words',
  'audio',
  'tokens',
  'latency',
  'cost',
] as const

export type ColumnId = (typeof columnIds)[number]

export const pageSizes = ['10', '25', '50', '100'] as const

const columnId = z.enum(columnIds)

const preferences = z.object({
  order: z
    .array(columnId)
    .refine((order) => order.length === columnIds.length && new Set(order).size === order.length),
  hidden: z.array(columnId).refine((hidden) => !hidden.includes('time')),
  sort: z.object({ id: columnId, desc: z.boolean() }),
  size: z.enum(pageSizes),
})

export type TablePreferences = z.infer<typeof preferences>

export const defaultPreferences = (): TablePreferences => ({
  order: [...columnIds],
  hidden: ['project', 'text', 'tokens'],
  sort: { id: 'time', desc: true },
  size: '10',
})

const key = 'openyap.analytics.table'

/** Reads what an earlier version saved, or the defaults when it does not fit any more. */
export function readPreferences(text: string | null): TablePreferences {
  try {
    return preferences.parse(JSON.parse(text ?? ''))
  } catch {
    return defaultPreferences()
  }
}

export const loadPreferences = (): TablePreferences => readPreferences(localStorage.getItem(key))

export function savePreferences(value: TablePreferences): void {
  localStorage.setItem(key, JSON.stringify(value))
}

/** Numbers and times start with the largest, texts with the first. A third press goes back to the newest. */
export function nextSort(sort: TablePreferences['sort'], id: ColumnId): TablePreferences['sort'] {
  const first = !['model', 'kind', 'app', 'project'].includes(id)

  if (sort.id !== id) return { id, desc: first }
  if (sort.desc === first) return { id, desc: !first }

  return defaultPreferences().sort
}

/** Moves a column before another one, or to the end with null. */
export function moveColumn(order: ColumnId[], id: ColumnId, before: ColumnId | null): ColumnId[] {
  if (before === id) return order

  const next = order.filter((item) => item !== id)

  next.splice(before === null ? next.length : next.indexOf(before), 0, id)

  return next
}
