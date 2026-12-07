import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { providerInfo } from '@shared/providers'
import type { ProviderSource } from '@shared/providers'
import { catalogModel } from './catalog'
import type { CatalogModel } from './catalog'
import type { Key } from './keys'

export type ModelList =
  | { status: 'loading' }
  | { status: 'error'; error: string; retrying: boolean }
  | { status: 'ready'; models: CatalogModel[]; refreshing: boolean }

export type ListSource = ProviderSource & { key: Key | null }

const loading: ModelList = { status: 'loading' }
const lists = new Map<string, ModelList>()
const listeners = new Set<() => void>()

function set(id: string, list: ModelList) {
  lists.set(id, list)
  for (const listener of listeners) listener()
}

// A public list, so its keys share it. A replaced secret can list other models.
const cacheId = ({ provider, baseUrl, key }: ListSource) =>
  providerInfo[provider].publicCatalog
    ? provider
    : [provider, baseUrl, key?.ref, key?.lastFour, key?.createdAt].join('|')

async function load(source: ListSource): Promise<void> {
  const id = cacheId(source)
  const before = lists.get(id)

  if (before && listBusy(before)) return
  if (before?.status === 'error') set(id, { ...before, retrying: true })
  else set(id, before?.status === 'ready' ? { ...before, refreshing: true } : loading)

  const reply = await window.openyapApp
    .listModels({
      provider: source.provider,
      baseUrl: source.baseUrl,
      keyRef: source.key?.ref ?? null,
    })
    .catch(() => ({ ok: false as const, error: 'Could not list models' }))

  if (reply.ok)
    set(id, { status: 'ready', models: reply.value.map(catalogModel), refreshing: false })
  else if (before?.status === 'ready') {
    set(id, { ...before, refreshing: false })
    toast.error(reply.error)
  } else set(id, { status: 'error', error: reply.error, retrying: false })
}

function subscribe(listener: () => void) {
  listeners.add(listener)

  return () => {
    listeners.delete(listener)
  }
}

/** The models of a provider. It loads once per provider, base URL and key, when a page first shows it. */
export function useModelList(source: ListSource, active: boolean) {
  const id = cacheId(source)
  const list = useSyncExternalStore(subscribe, () => lists.get(id))

  useEffect(() => {
    const before = lists.get(id)

    if (active && (!before || before.status === 'error')) void load(source)
  }, [active, id, source])

  const refresh = useCallback(() => {
    void load(source)
  }, [source])

  return { list: list ?? loading, refresh }
}

export const listBusy = (list: ModelList): boolean =>
  list.status === 'loading' ||
  (list.status === 'ready' && list.refreshing) ||
  (list.status === 'error' && list.retrying)
