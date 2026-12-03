import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Reply, RequestOutput } from '@shared/app-ipc'
import { toast } from 'sonner'
import type { UpdateState } from '@shared/update'

type UpdateSnapshot = RequestOutput<'getUpdate'>

type UpdateContextValue = {
  snapshot: UpdateSnapshot | null
  confirmed: boolean
  check(): void
  install(): void
}

const UpdateContext = createContext<UpdateContextValue | null>(null)

export function useUpdate() {
  const value = use(UpdateContext)

  if (!value) throw new Error('useUpdate must be used within an UpdateProvider.')

  return value
}

export function UpdateProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<UpdateSnapshot | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const initial = useRef<Promise<Reply<UpdateSnapshot>> | null>(null)
  const manual = useRef(false)

  useEffect(() => {
    let active = true
    let latest: UpdateState | null = null

    const off = window.openyapApp.onUpdate((state) => {
      latest = state
      setSnapshot((current) => current && { ...current, state })

      if (state.kind !== 'checking') {
        setConfirmed(manual.current && state.kind === 'idle')
        manual.current = false
      }
    })

    initial.current ??= window.openyapApp.getUpdate()

    void initial.current
      .then((reply) => {
        if (!active) return
        if (reply.ok)
          setSnapshot(
            (current) => current ?? { ...reply.value, state: latest ?? reply.value.state },
          )
        else toast.error(reply.error)
      })
      .catch(() => {
        if (active) toast.error('Could not load update status')
      })

    return () => {
      active = false
      off()
    }
  }, [])

  useEffect(() => {
    if (!confirmed) return

    const timer = setTimeout(() => setConfirmed(false), 5000)

    return () => clearTimeout(timer)
  }, [confirmed])

  const run = useCallback(async (request: () => Promise<Reply<undefined>>) => {
    try {
      const reply = await request()

      if (!reply.ok) {
        manual.current = false
        toast.error(reply.error)
      }
    } catch {
      manual.current = false
      toast.error('Could not contact the updater')
    }
  }, [])

  function check() {
    manual.current = true
    setConfirmed(false)
    void run(() => window.openyapApp.checkForUpdate())
  }

  function install() {
    void run(() => window.openyapApp.installUpdate())
  }

  return <UpdateContext value={{ snapshot, confirmed, check, install }}>{children}</UpdateContext>
}
