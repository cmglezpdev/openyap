import { useCallback, useEffect, useState } from 'react'
import type { MicrophoneAccess } from '@shared/app-ipc'

export function usePermissions() {
  const [microphone, setMicrophone] = useState<MicrophoneAccess | null>(null)
  const [accessibility, setAccessibility] = useState<'granted' | 'denied' | null>(null)
  const [asking, setAsking] = useState(false)
  const [readError, setReadError] = useState('')
  // A failed request stays visible until the user retries or Accessibility is granted.
  const [requestError, setRequestError] = useState('')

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

        if (access.ok && access.value === 'granted') {
          setAsking(false)
          setRequestError('')
        }

        setReadError(!mic.ok ? mic.error : !access.ok ? access.error : '')
      } catch {
        if (active) setReadError('Could not check permissions')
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

  // macOS gives no answer to the request, so the wait ends when the user comes back to OpenYap or after a while.
  useEffect(() => {
    if (!asking) return

    const stop = () => setAsking(false)
    const timer = setTimeout(stop, 15_000)

    window.addEventListener('focus', stop)

    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', stop)
    }
  }, [asking])

  const requestAccessibility = useCallback(async () => {
    setAsking(true)
    setRequestError('')

    try {
      const reply = await window.openyapApp.requestAccessibility()

      if (reply.ok) return

      setAsking(false)
      setRequestError(reply.error)
    } catch {
      setAsking(false)
      setRequestError('Could not request Accessibility permission')
    }
  }, [])

  return {
    microphone,
    accessibility,
    // True from the request until Accessibility is granted, the request fails, the window regains focus, or 15 seconds pass.
    asking,
    error: requestError || readError,
    requestAccessibility,
  }
}

export type Permissions = ReturnType<typeof usePermissions>
