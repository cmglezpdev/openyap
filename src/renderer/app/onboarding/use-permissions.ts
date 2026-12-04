import { useCallback, useEffect, useRef, useState } from 'react'
import type { MicrophoneAccess } from '@shared/app-ipc'

export function usePermissions() {
  const [microphone, setMicrophone] = useState<MicrophoneAccess | null>(null)
  const [accessibility, setAccessibility] = useState<'granted' | 'denied' | null>(null)
  const [asking, setAsking] = useState(false)
  const [readError, setReadError] = useState('')
  // A failed request stays visible until the user retries or Accessibility is granted.
  const [requestError, setRequestError] = useState('')
  const askingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const stopAsking = useCallback(function stopAsking() {
    clearTimeout(askingTimer.current)
    window.removeEventListener('focus', stopAsking)
    setAsking(false)
  }, [])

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
          stopAsking()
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
      clearTimeout(askingTimer.current)
      window.removeEventListener('focus', stopAsking)
    }
  }, [stopAsking])

  const requestAccessibility = useCallback(async () => {
    setAsking(true)
    setRequestError('')
    clearTimeout(askingTimer.current)
    // macOS gives no answer, so wait for a grant, a return to OpenYap, or the timeout.
    askingTimer.current = setTimeout(stopAsking, 15_000)
    window.addEventListener('focus', stopAsking)

    try {
      const reply = await window.openyapApp.requestAccessibility()

      if (reply.ok) return

      stopAsking()
      setRequestError(reply.error)
    } catch {
      stopAsking()
      setRequestError('Could not request Accessibility permission')
    }
  }, [stopAsking])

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
