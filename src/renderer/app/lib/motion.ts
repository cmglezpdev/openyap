import { useLayoutEffect, useRef } from 'react'

const out = 'cubic-bezier(0.16, 1, 0.3, 1)'

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Element.animate that does nothing with reduced motion. */
export function animate(
  element: Element,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions = {},
): Animation | undefined {
  if (reducedMotion()) return undefined

  return element.animate(keyframes, { duration: 300, easing: out, ...options })
}

/**
 * Moves the children with data-key to their new places when `order` changes, and fades new ones in.
 * `order` is a string of the keys in order.
 */
export function useFlip<T extends HTMLElement>(order: string, duration = 380) {
  const ref = useRef<T>(null)
  const places = useRef<Map<string, { x: number; y: number }>>(new Map())

  useLayoutEffect(() => {
    const list = ref.current

    if (!list) return

    const measure = () => {
      const next: typeof places.current = new Map()

      for (const child of list.querySelectorAll<HTMLElement>('[data-key]'))
        if (child.offsetParent && child.dataset.key)
          next.set(child.dataset.key, { x: child.offsetLeft, y: child.offsetTop })

      return next
    }

    const before = places.current
    const after = measure()

    places.current = after

    if (before.size)
      for (const child of list.querySelectorAll<HTMLElement>('[data-key]')) {
        const key = child.dataset.key ?? ''
        const from = before.get(key)
        const to = after.get(key)

        if (!to) continue

        if (!from) {
          animate(
            child,
            [
              { opacity: 0, scale: 0.97 },
              { opacity: 1, scale: 1 },
            ],
            { duration },
          )
        } else if (from.x !== to.x || from.y !== to.y) {
          animate(
            child,
            [
              { transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)` },
              { transform: 'none' },
            ],
            { duration },
          )
        }
      }

    const observer = new ResizeObserver(() => {
      places.current = measure()
    })

    observer.observe(list)

    return () => observer.disconnect()
  }, [order, duration])

  return ref
}
