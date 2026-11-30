// The main window can be asked for a page before React subscribes, so the last request waits for the first listener.
export function bufferLatest<T>(
  subscribe: (listener: (value: T) => void) => unknown,
): (listener: (value: T) => void) => () => void {
  const listeners = new Set<(value: T) => void>()
  let missed: { value: T } | null = null

  subscribe((value) => {
    if (listeners.size === 0) missed = { value }

    for (const listener of [...listeners]) listener(value)
  })

  return (listener) => {
    listeners.add(listener)

    const first = missed

    missed = null
    if (first) listener(first.value)

    return () => {
      listeners.delete(listener)
    }
  }
}
