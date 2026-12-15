import { useEffect, useSyncExternalStore } from 'react'
import type { UsageEntry } from '@shared/usage'

type Usage = { entries: UsageEntry[]; loaded: boolean; error: string }

let usage: Usage = { entries: [], loaded: false, error: '' }
let stop: (() => void) | undefined
let reload: (() => void) | undefined
let activePages = 0
let stale = false
const listeners = new Set<() => void>()

function set(patch: Partial<Usage>) {
  usage = { ...usage, ...patch }
  for (const listener of listeners) listener()
}

function start() {
  let version = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  async function refresh(ticket: number): Promise<void> {
    stale = false
    performance.mark('openyap:analytics:request')

    try {
      const reply = await window.openyapApp.listUsage()

      if (ticket !== version) return

      performance.mark('openyap:analytics:received')
      set(reply.ok ? { entries: reply.value, loaded: true, error: '' } : { error: reply.error })
    } catch {
      if (ticket === version) set({ error: 'Could not load usage' })
    }
  }

  const off = window.openyapApp.onUsageChanged(() => {
    const ticket = ++version

    stale = true
    clearTimeout(timer)
    if (activePages && !document.hidden)
      timer = setTimeout(() => {
        void refresh(ticket)
      }, 30)
  })

  const visible = () => {
    if (!activePages) stale = true
    else if (!document.hidden) void refresh(++version)
  }

  reload = visible
  document.addEventListener('visibilitychange', visible)
  void refresh(version)

  return () => {
    version++
    reload = undefined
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

/** Every recorded request. All callers share one load, which follows new usage while a caller's page is active. */
export function useUsage(active: boolean): Usage {
  useEffect(() => {
    if (!active) return

    activePages++
    if (stale) reload?.()

    return () => {
      activePages--
    }
  }, [active])

  return useSyncExternalStore(subscribe, () => usage)
}
