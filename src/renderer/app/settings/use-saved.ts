import { useCallback, useEffect, useRef, useState } from 'react'

export function useSaved(duration = 1600) {
  const [visible, setVisible] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])

  const reset = useCallback(() => {
    clearTimeout(timer.current)
    setVisible(false)
  }, [])

  const ping = useCallback(() => {
    clearTimeout(timer.current)
    setVisible(true)
    timer.current = setTimeout(() => setVisible(false), duration)
  }, [duration])

  return { visible, ping, reset }
}
