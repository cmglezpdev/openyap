import { useEffect, useState } from 'react'
import type { Reply, RequestOutput } from '@shared/app-ipc'
import type { HistoryQuery } from '@shared/history'
import { toast } from 'sonner'

export async function historyAction(send: () => Promise<Reply<undefined>>): Promise<boolean> {
  try {
    const reply = await send()

    if (!reply.ok) toast.error(reply.error)

    return reply.ok
  } catch {
    toast.error('Could not complete this action')

    return false
  }
}

export function useHistory(active: boolean) {
  const [query, setQuery] = useState<HistoryQuery>({
    limit: 50,
    search: '',
    apps: [],
    projects: [],
  })

  const [history, setHistory] = useState<RequestOutput<'listHistory'>>({
    entries: [],
    total: 0,
    more: false,
    warning: null,
  })

  const [filters, setFilters] = useState<RequestOutput<'listHistoryFilters'>>({
    apps: [],
    projects: [],
  })

  const [storage, setStorage] = useState({ bytes: 0, files: 0 })
  const [allCount, setAllCount] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!active) return

    let live = true
    let version = 0
    let timer: ReturnType<typeof setTimeout> | undefined

    async function refresh(ticket: number) {
      try {
        const results = await Promise.all([
          window.openyapApp.listHistory(query),
          window.openyapApp.listHistoryFilters(),
          window.openyapApp.historyStorage(),
          window.openyapApp.listHistory({ limit: 1, search: '', apps: [], projects: [] }),
        ])

        if (!live || ticket !== version) return

        const [rows, options, audio, all] = results

        if (rows.ok) {
          setHistory(rows.value)
          setLoaded(true)
          setError('')
        } else setError(rows.error)
        if (options.ok) setFilters(options.value)
        else setError(options.error)
        if (audio.ok) setStorage(audio.value)
        else setError(audio.error)
        if (all.ok) setAllCount(all.value.total)
      } catch {
        if (live && ticket === version) setError('Could not load history')
      }
    }

    const schedule = (delay: number) => {
      const ticket = ++version

      clearTimeout(timer)

      timer = setTimeout(() => {
        void refresh(ticket)
      }, delay)
    }

    const off = window.openyapApp.onHistoryChanged(() => {
      if (!document.hidden) schedule(30)
    })

    const visible = () => {
      if (!document.hidden) {
        setNow(Date.now())
        schedule(0)
      }
    }

    document.addEventListener('visibilitychange', visible)
    schedule(query.search ? 150 : 0)

    const clock = setInterval(() => {
      if (!document.hidden) setNow(Date.now())
    }, 60_000)

    return () => {
      live = false
      off()
      clearTimeout(timer)
      clearInterval(clock)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [query, active, revision])

  const reset = () => setQuery({ limit: 50, search: '', apps: [], projects: [] })

  return {
    ...history,
    query,
    setQuery,
    filters,
    storage,
    allCount,
    loaded,
    error,
    now,
    reset,
    refresh: () => setRevision((value) => value + 1),
  }
}
