import { createContext, use, useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { Reply, SettingsView } from '@shared/app-ipc'

type SettingsContextValue = {
  /** Null until the first load ends. It stays null when that load fails. */
  settings: SettingsView | null
  error: string
  /** Runs a request that returns the settings and applies its reply. It never rejects. */
  save(request: () => Promise<Reply<SettingsView>>, failure: string): Promise<Reply<SettingsView>>
  addKey(key: SettingsView['keys'][number]): void
}

const SettingsContext = createContext<SettingsContextValue | null>(null)

export function useSettings(): SettingsContextValue {
  const value = use(SettingsContext)

  if (!value) throw new Error('useSettings must be used within a SettingsProvider.')

  return value
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<SettingsView | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    void window.openyapApp
      .getSettings()
      .catch(() => ({ ok: false as const, error: 'Could not load settings' }))
      .then((reply) => {
        if (!active) return
        if (reply.ok) setSettings((current) => current ?? reply.value)
        else setError(reply.error)
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(
    () =>
      window.openyapApp.onPillPositionChanged((pillPosition) => {
        setSettings((current) => current && { ...current, pillPosition })
      }),
    [],
  )

  // Login Items can change in System Settings while OpenYap runs, so read them again on focus.
  useEffect(() => {
    const refresh = (): void => {
      void window.openyapApp
        .getSettings()
        .then((reply) => {
          if (reply.ok)
            setSettings(
              (current) => current && { ...current, openAtLogin: reply.value.openAtLogin },
            )
        })
        .catch(() => {})
    }

    window.addEventListener('focus', refresh)

    return () => window.removeEventListener('focus', refresh)
  }, [])

  const save = useCallback<SettingsContextValue['save']>(async (request, failure) => {
    try {
      const reply = await request()

      if (reply.ok) setSettings(reply.value)

      return reply
    } catch {
      return { ok: false, error: failure }
    }
  }, [])

  const addKey = useCallback<SettingsContextValue['addKey']>((key) => {
    setSettings((current) => current && { ...current, keys: [...current.keys, key] })

    // A new key can reconnect models whose key was lost, so read the models again.
    void window.openyapApp
      .getSettings()
      .then((reply) => {
        if (reply.ok)
          setSettings((current) => current && { ...current, models: reply.value.models })
      })
      .catch(() => {})
  }, [])

  const value = useMemo(() => ({ settings, error, save, addKey }), [settings, error, save, addKey])

  return <SettingsContext value={value}>{children}</SettingsContext>
}
