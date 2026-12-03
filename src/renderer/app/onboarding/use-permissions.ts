import { useCallback, useEffect, useState } from 'react'
import type { MicrophoneAccess } from '@shared/app-ipc'

export function usePermissions() {
  const [microphone, setMicrophone] = useState<MicrophoneAccess | null>(null)
  const [accessibility, setAccessibility] = useState<'granted' | 'denied' | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    let pending = false

    async function refresh() {
      if (document.hidden || pending) return

      pending = true

      try {
        const [mic, access] = await Promise.all([
          window.openyapApp.getMicrophone(),
          window.openyapApp.getAccessibility(),
        ])

        if (!active) return
        if (mic.ok) setMicrophone(mic.value)
        if (access.ok) setAccessibility(access.value)

        setError(!mic.ok ? mic.error : !access.ok ? access.error : '')
      } catch {
        if (active) setError('Could not check permissions')
      } finally {
        pending = false
      }
    }

    const visible = () => {
      void refresh()
    }

    visible()

    const timer = setInterval(visible, 500)

    document.addEventListener('visibilitychange', visible)
    window.addEventListener('focus', visible)

    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('focus', visible)
    }
  }, [])

  const requestAccessibility = useCallback(async () => {
    try {
      const reply = await window.openyapApp.requestAccessibility()

      if (!reply.ok) setError(reply.error)
    } catch {
      setError('Could not request Accessibility permission')
    }
  }, [])

  return { microphone, accessibility, error, requestAccessibility }
}

export type Permissions = ReturnType<typeof usePermissions>
