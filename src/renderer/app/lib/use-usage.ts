import { useState, useSyncExternalStore } from 'react'
import type { UsageEntry } from '@shared/usage'

type Usage = { entries: UsageEntry[]; loaded: boolean; error: string }

let usage: Usage = { entries: [], loaded: false, error: '' }
let stop: (() => void) | undefined
const listeners = new Set<() => void>()

function set(patch: Partial<Usage>) {
  usage = { ...usage, ...patch }
  for (const listener of listeners) listener()
}

// The order of the list that main sends.
function newestFirst(a: UsageEntry, b: UsageEntry): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1

  return b.id - a.id
}

function upsert(changed: UsageEntry[]) {
  // A dictation changes its history row several times, and most of those changes leave its usage rows as they were.
  const fresh = changed.filter((entry) => {
    const known = usage.entries.find(({ id }) => id === entry.id)

    return !known || JSON.stringify(known) !== JSON.stringify(entry)
  })

  if (!fresh.length) return

  const ids = new Set(fresh.map((entry) => entry.id))

  set({
    entries: [...usage.entries.filter((entry) => !ids.has(entry.id)), ...fresh].sort(newestFirst),
  })
}

function start() {
  let version = 0
  // The version of the last list that arrived. A change that comes before it reads the list again.
  let settled = -1
  let missed = false
  let timer: ReturnType<typeof setTimeout> | undefined

  async function refresh(ticket: number): Promise<void> {
    performance.mark('openyap:analytics:request')

    try {
      const reply = await window.openyapApp.listUsage()

      if (ticket !== version) return

      settled = ticket
      performance.mark('openyap:analytics:received')
      set(reply.ok ? { entries: reply.value, loaded: true, error: '' } : { error: reply.error })
    } catch {
      if (ticket !== version) return

      settled = ticket
      set({ error: 'Could not load usage' })
    }
  }

  function reload() {
    const ticket = ++version

    clearTimeout(timer)

    timer = setTimeout(() => {
      void refresh(ticket)
    }, 30)
  }

  const off = window.openyapApp.onUsageChanged((changed) => {
    if (document.hidden) missed = true
    else if (changed && settled === version) upsert(changed)
    else reload()
  })

  const visible = () => {
    if (document.hidden || !missed) return

    missed = false
    clearTimeout(timer)
    void refresh(++version)
  }

  document.addEventListener('visibilitychange', visible)
  void refresh(version)

  return () => {
    version++
    off()
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', visible)
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  stop ??= start()

  return () => {
    listeners.delete(listener)
    if (listeners.size) return

    stop?.()
    stop = undefined
  }
}

/** Every recorded request, shared by all callers and kept current with new usage. */
export const usageStore = { subscribe, get: (): Usage => usage }

/** Every recorded request. While its page is inactive, it keeps what the page last showed. */
export function useUsage(active: boolean): Usage {
  const latest = useSyncExternalStore(usageStore.subscribe, usageStore.get)
  const [shown, setShown] = useState(latest)

  if (active && shown !== latest) setShown(latest)

  return active ? latest : shown
}
