import type { ModelInfo } from '@shared/providers'
import type { ModelRole } from '@shared/settings'
import { labOf } from '@/lib/logos'
import type { Lab } from '@/lib/logos'
import { priceRank } from './pricing'
import type { Month } from './pricing'

export type CatalogModel = ModelInfo & { label: string; by: Lab; text: string }

export function catalogModel(model: ModelInfo): CatalogModel {
  const label = model.name ?? model.id
  const by = labOf(model.id, model.lab)

  return { ...model, label, by, text: `${label} ${model.id} ${by.name}`.toLowerCase() }
}

/** A model that the user typed, or that the provider does not list. */
export const unlisted = (id: string): CatalogModel =>
  catalogModel({
    id,
    name: null,
    lab: null,
    description: null,
    contextTokens: null,
    releasedAt: null,
    realtime: false,
    price: { inputPerMillion: null, outputPerMillion: null, perMinute: null },
    role: 'unknown',
  })

export type Sort = 'lab' | 'price' | 'new' | 'name'
export type Filter = { query: string; labs: readonly string[]; sort: Sort }

export const words = (query: string): string[] =>
  query.trim().toLowerCase().split(/\s+/).filter(Boolean)

export type Group = { id: string; label: string | null; models: CatalogModel[] }

type Arrangement = {
  role: ModelRole
  month: Month | null
  /** The lab that comes first when the list is sorted by lab. */
  firstLab: string | null
  /** The server does not say what its models do. */
  unknownRoles: boolean
}

const looksLikeSpeech = (id: string) => /whisper|transcri|parakeet|voxtral|scribe|stt/i.test(id)

/** The models of a list that match the filter, in order and in groups. */
export function arrange(
  models: readonly CatalogModel[],
  { query, labs, sort }: Filter,
  { role, month, firstLab, unknownRoles }: Arrangement,
): Group[] {
  const wanted = words(query)

  const newest = (a: CatalogModel, b: CatalogModel) =>
    (b.releasedAt ?? '').localeCompare(a.releasedAt ?? '')

  const byName = (a: CatalogModel, b: CatalogModel) => a.label.localeCompare(b.label)

  const order: Record<Sort, (a: CatalogModel, b: CatalogModel) => number> = {
    lab: (a, b) =>
      Number(b.by.id === firstLab) - Number(a.by.id === firstLab) ||
      a.by.name.localeCompare(b.by.name) ||
      newest(a, b) ||
      byName(a, b),
    price: (a, b) => {
      const left = priceRank(role, a.price, month)
      const right = priceRank(role, b.price, month)

      return left === right ? byName(a, b) : left - right
    },
    new: (a, b) => newest(a, b) || byName(a, b),
    name: byName,
  }

  const found = models
    .filter(
      (model) =>
        (!labs.length || labs.includes(model.by.id)) &&
        wanted.every((word) => model.text.includes(word)),
    )
    .toSorted(order[sort])

  if (!found.length) return []

  const all: Group[] = [{ id: 'all', label: null, models: found }]

  if (unknownRoles) {
    const isLikely = (model: CatalogModel) =>
      looksLikeSpeech(model.id) === (role === 'transcription')

    const likely = found.filter(isLikely)

    if (likely.length === found.length) return all

    const rest: Group = {
      id: 'rest',
      label: 'Other ids from this server',
      models: found.filter((model) => !isLikely(model)),
    }

    return likely.length
      ? [
          {
            id: 'likely',
            label: role === 'transcription' ? 'Looks like speech to text' : 'Looks like text',
            models: likely,
          },
          rest,
        ]
      : [rest]
  }

  if (sort !== 'lab' || wanted.length || models.length <= 15) return all

  return [...Map.groupBy(found, (model) => model.by.id)].map(([id, group]) => ({
    id,
    label: group[0]?.by.name ?? id,
    models: group,
  }))
}

export type LabCount = Lab & { count: number }

export function labsOf(models: readonly CatalogModel[]): LabCount[] {
  return [...Map.groupBy(models, (model) => model.by.id).values()]
    .flatMap((group) => (group[0] ? [{ ...group[0].by, count: group.length }] : []))
    .toSorted((a, b) => a.name.localeCompare(b.name))
}

/** The `room` labs with the most models, in the order of the list. The pressed ones come before others. */
export function visibleLabs(
  labs: readonly LabCount[],
  pressed: readonly string[],
  room: number,
): LabCount[] {
  const shown = new Set(
    labs
      .toSorted(
        (a, b) =>
          Number(pressed.includes(b.id)) - Number(pressed.includes(a.id)) || b.count - a.count,
      )
      .slice(0, room)
      .map((lab) => lab.id),
  )

  return labs.filter((lab) => shown.has(lab.id))
}

/** The model id in the search field, when the list does not have it. */
export function typedId(query: string, models: readonly CatalogModel[]): string | null {
  const id = query.trim()

  return id.length > 2 && !/\s/.test(id) && !models.some((model) => model.id === id) ? id : null
}
