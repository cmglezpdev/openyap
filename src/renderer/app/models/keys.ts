import type { SettingsView } from '@shared/app-ipc'
import { keyMatches } from '@shared/key-binding'
import type { KeySource } from '@shared/key-binding'
import type { ModelRole } from '@shared/settings'
import { providerOf } from '@/lib/logos'
import { modelRoles } from './roles'

export type Key = SettingsView['keys'][number]
export type Models = SettingsView['models']

/** Null when nothing proves which provider the key belongs to. */
export function sourceOf(key: Key): KeySource | null {
  if (!key.binding) return null

  return key.binding.provider === 'openai-compatible'
    ? { provider: 'openai-compatible', baseUrl: key.baseUrl }
    : { provider: key.binding.provider, baseUrl: null }
}

export const readable = (key: Key): boolean => key.lastFour !== null && key.binding !== null

export const mask = (key: Key): string =>
  key.lastFour === null ? 'Unreadable' : `••••${key.lastFour}`

export function providerOfKey(key: Key) {
  const source = sourceOf(key)

  return source ? providerOf(source) : { id: 'generic', name: 'Unknown provider' }
}

export const usedBy = (key: Key, models: Models): ModelRole[] =>
  modelRoles.filter((role) => models[role]?.keyRef === key.ref)

/** The keys that every role of this key can use instead. */
export function replacementsFor(key: Key, keys: readonly Key[], models: Models): Key[] {
  const configs = usedBy(key, models).flatMap((role) => models[role] ?? [])

  return keys.filter(
    (other) =>
      other.ref !== key.ref &&
      readable(other) &&
      configs.every((config) => keyMatches(other.binding, config)),
  )
}

// Keys from before the URL was required have none for OpenAI.
const baseOf = ({ baseUrl }: KeySource) => baseUrl ?? 'https://api.openai.com/v1'

export const sameServer = (left: KeySource, right: KeySource): boolean =>
  left.provider === right.provider && baseOf(left) === baseOf(right)

/** Asks the provider about the key before it is stored. Null when the provider accepts it. */
export async function keyProblem(source: KeySource, key: string): Promise<string | null> {
  const reply = await window.openyapApp
    .checkKey({ ...source, key })
    .catch(() => ({ ok: false as const, error: 'Could not check the key' }))

  return reply.ok ? null : reply.error
}

export const rejected = (problem: string): boolean => problem.includes('rejected this API key')

export const nameTaken = (name: string, keys: readonly Key[], except?: Key): boolean =>
  keys.some(
    (key) => key.ref !== except?.ref && key.name.toLowerCase() === name.trim().toLowerCase(),
  )
