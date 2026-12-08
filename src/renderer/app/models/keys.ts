import type { SettingsView } from '@shared/app-ipc'
import { keyMatches } from '@shared/secrets/binding'
import type { ModelRole } from '@shared/models'
import { keyRefusedMessage, providerInfo } from '@shared/providers'
import type { ProviderSource } from '@shared/providers'
import { providerOf } from '@/lib/logos'
import { modelRoles } from './roles'

export type Key = SettingsView['keys'][number]
export type Models = SettingsView['models']

/** Null when nothing proves which provider the key belongs to. */
export function sourceOf(key: Key): ProviderSource | null {
  return key.binding && { provider: key.binding.provider, baseUrl: key.baseUrl }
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
const baseOf = ({ provider, baseUrl }: ProviderSource) => baseUrl ?? providerInfo[provider].baseUrl

export const sameServer = (left: ProviderSource, right: ProviderSource): boolean =>
  left.provider === right.provider && baseOf(left) === baseOf(right)

/** Asks the provider about the key before it is stored. Null when the provider accepts it. */
export async function keyProblem(source: ProviderSource, key: string): Promise<string | null> {
  const reply = await window.openyapApp
    .checkKey({ ...source, key })
    .catch(() => ({ ok: false as const, error: 'Could not check the key' }))

  return reply.ok ? null : reply.error
}

export const rejected = (problem: string): boolean => problem.includes(keyRefusedMessage)

export const nameTaken = (name: string, keys: readonly Key[], except?: Key): boolean =>
  keys.some(
    (key) => key.ref !== except?.ref && key.name.toLowerCase() === name.trim().toLowerCase(),
  )
