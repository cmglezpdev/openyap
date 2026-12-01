import type { ModelInfo } from '@shared/providers'
import type { ModelRole } from '@shared/settings'
import type { UsageEntry } from '@shared/usage'

/** What the user's own requests of one role say about models and prices. */
export type RoleUsage = {
  /** The last 30 days. Null without requests. */
  month: Month | null
  speeds: ReadonlyMap<string, { count: number; ms: number }>
  /** What the last 30 days really cost, by model. */
  spent: ReadonlyMap<string, number>
}

export type Month = { minutes: number; tokensIn: number; tokensOut: number }

export function usageOf(
  role: ModelRole,
  entries: readonly UsageEntry[],
  now = Date.now(),
): RoleUsage {
  const since = now - 30 * 24 * 60 * 60 * 1000
  const own = entries.filter((entry) => entry.kind === role)
  const recent = own.filter((entry) => Date.parse(entry.createdAt) >= since)
  const times = new Map<string, number[]>()
  const spent = new Map<string, number>()

  for (const { model, elapsedMs } of own) {
    if (elapsedMs === null) continue

    const list = times.get(model)

    if (list) list.push(elapsedMs)
    else times.set(model, [elapsedMs])
  }

  for (const { model, costUsd } of recent)
    if (costUsd !== null) spent.set(model, (spent.get(model) ?? 0) + costUsd)

  const sum = (field: 'audioSeconds' | 'inputTokens' | 'outputTokens') =>
    recent.reduce((total, entry) => total + (entry[field] ?? 0), 0)

  return {
    month: recent.length
      ? {
          minutes: sum('audioSeconds') / 60,
          tokensIn: sum('inputTokens'),
          tokensOut: sum('outputTokens'),
        }
      : null,
    speeds: new Map(
      [...times].map(([model, list]) => {
        const sorted = list.toSorted((a, b) => a - b)

        return [model, { count: list.length, ms: sorted[sorted.length >> 1] ?? 0 }]
      }),
    ),
    spent,
  }
}

type Price = ModelInfo['price']

/** USD for a month like the user's last 30 days, or null when the provider lists no price for it. */
export function monthly(role: ModelRole, price: Price, month: Month | null): number | null {
  if (!month) return null

  if (role === 'transcription')
    return price.perMinute === null || !month.minutes ? null : price.perMinute * month.minutes

  if (price.inputPerMillion === null || price.outputPerMillion === null) return null
  if (!month.tokensIn && !month.tokensOut) return null

  return (
    (price.inputPerMillion * month.tokensIn + price.outputPerMillion * month.tokensOut) / 1_000_000
  )
}

// Without usage, models compare by one minute, or by a cleanup that reads more than it writes.
const typical: Month = { minutes: 1, tokensIn: 3, tokensOut: 1 }

/** Orders models by price. Infinity without a price. */
export const priceRank = (role: ModelRole, price: Price, month: Month | null): number =>
  monthly(role, price, month) ?? monthly(role, price, typical) ?? Infinity

export const seconds = (ms: number): string => `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`

export function perMillion(value: number): string {
  if (value === 0) return '$0'
  if (value >= 1) return `$${value.toFixed(2)}`

  return `$${value.toFixed(3).replace(/0$/, '')}`
}

export const perMinute = (value: number): string => `$${value.toFixed(4)}`

export function money(value: number): string {
  if (value === 0) return '$0'

  return value < 0.00995 ? `$${Number(value.toPrecision(2))}` : `$${value.toFixed(2)}`
}

/** A cost with the digits that a column of small costs needs. */
export function columnMoney(value: number): string {
  if (value === 0) return '$0'

  return value < 1 ? `$${value.toFixed(4)}` : `$${value.toFixed(2)}`
}

/** The cost of one request. */
export function requestCost(value: number | null): string {
  if (value === null) return 'no price'
  if (value === 0) return 'free'

  return value < 0.01 ? `$${value.toFixed(6)}` : `$${value.toFixed(4)}`
}

function tokenPrice({ inputPerMillion, outputPerMillion }: Price): string | null {
  if (inputPerMillion === null) return null
  if (outputPerMillion === null) return `${perMillion(inputPerMillion)} per 1M tokens`

  return inputPerMillion + outputPerMillion === 0
    ? 'Free'
    : `${perMillion(inputPerMillion)} in · ${perMillion(outputPerMillion)} out per 1M`
}

export function priceLine(role: ModelRole, price: Price): string {
  if (role === 'transcription' && price.perMinute !== null)
    return `${perMinute(price.perMinute)} per minute`

  return tokenPrice(price) ?? 'No price listed'
}

export function contextSize(value: number): string {
  if (value >= 1e6) return `${Number((value / 1e6).toFixed(2))}M`

  return value >= 1000 ? `${Math.round(value / 1000)}K` : String(value)
}

export type Tag = { kind: 'cheapest' | 'fastest'; label: string; tip: string }

/** The models that the user's own data singles out. */
export function tagsOf(
  role: ModelRole,
  models: readonly Pick<ModelInfo, 'id' | 'price'>[],
  usage: RoleUsage,
): ReadonlyMap<string, Tag[]> {
  const tags = new Map<string, Tag[]>()
  const add = (id: string, tag: Tag) => tags.set(id, [...(tags.get(id) ?? []), tag])

  const paid = models
    .map((model) => ({ id: model.id, rank: priceRank(role, model.price, usage.month) }))
    .filter(({ rank }) => rank > 0 && rank < Infinity)
    .toSorted((a, b) => a.rank - b.rank)

  const used = models
    .flatMap(({ id }) => {
      const speed = usage.speeds.get(id)

      return speed && speed.count >= 20 ? [{ id, ...speed }] : []
    })
    .toSorted((a, b) => a.ms - b.ms)

  if (paid[0] && paid.length > 2)
    add(paid[0].id, {
      kind: 'cheapest',
      label: 'Cheapest',
      tip: usage.month ? 'Lowest paid price for your last 30 days' : 'Lowest paid price',
    })

  if (used[0] && used.length > 1)
    add(used[0].id, {
      kind: 'fastest',
      label: 'Your fastest',
      tip: `Median ${seconds(used[0].ms)} over your ${used[0].count} requests, the fastest of the ${used.length} you have used`,
    })

  return tags
}
