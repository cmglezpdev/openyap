import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Key, ReactNode } from 'react'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { animate, reducedMotion } from '@/lib/motion'
import { cn } from '@/lib/utils'

/** Opens and closes its children with their height. They unmount while it is closed. */
export function Collapse({
  open,
  className,
  children,
}: {
  open: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <Collapsible open={open}>
      <CollapsibleContent>
        <div className={className}>{children}</div>
      </CollapsibleContent>
    </Collapsible>
  )
}

/** Animates its height when its content changes it. */
export function AutoHeight({ className, children }: { className?: string; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!outer.current || !inner.current) return

    const box = outer.current
    let last: { width: number; height: number } | null = null
    let running: Animation | undefined

    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return

      const { width, height } = entry.contentRect
      const moving = running?.playState === 'running'

      // A new width means that the window changed, and a size of zero that the page was hidden.
      if (last?.height && height && last.width === width && last.height !== height) {
        const from = moving ? box.getBoundingClientRect().height : last.height

        running?.cancel()

        running = animate(
          box,
          [
            { height: `${from}px`, overflow: 'clip' },
            { height: `${height}px`, overflow: 'clip' },
          ],
          { duration: 340 },
        )
      }

      last = { width, height }
    })

    observer.observe(inner.current)

    return () => {
      observer.disconnect()
      running?.cancel()
    }
  }, [])

  return (
    <div ref={outer} className={className}>
      <div ref={inner} className="flow-root">
        {children}
      </div>
    </div>
  )
}

/**
 * Slides its content in when `id` changes, and animates the height. The content comes from the right
 * when `index` grew, from the left when it fell, and only fades when it stayed.
 */
export function Swap({
  id,
  index = 0,
  className,
  children,
}: {
  id: Key
  index?: number
  className?: string
  children: ReactNode
}) {
  const [shown, setShown] = useState({ id, index, direction: 0, swaps: 0 })

  if (shown.id !== id)
    setShown({ id, index, direction: Math.sign(index - shown.index), swaps: shown.swaps + 1 })

  return (
    <AutoHeight className={className}>
      <div
        key={shown.swaps}
        className={cn(
          shown.swaps > 0 && 'animate-swap',
          shown.direction > 0 && '[--swap-from:18px]',
          shown.direction < 0 && '[--swap-from:-18px]',
        )}
      >
        {children}
      </div>
    </AutoHeight>
  )
}

const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

/** A number that counts from zero, and then from the number on screen. */
export function CountUp({
  value,
  format = integer.format,
  duration = 700,
  fromZero = true,
  className,
}: {
  value: number
  format?: (value: number) => ReactNode
  duration?: number
  fromZero?: boolean
  className?: string
}) {
  const [shown, setShown] = useState(() => (!fromZero || reducedMotion() ? value : 0))
  const current = useRef(shown)

  useEffect(() => {
    const start = current.current
    const begin = performance.now()
    let frame = 0

    const tick = (now: number) => {
      const t = reducedMotion() ? 1 : Math.min(1, Math.max(0, (now - begin) / duration))

      current.current = t === 1 ? value : start + (value - start) * (1 - (1 - t) ** 4)
      setShown(current.current)
      if (t < 1) frame = requestAnimationFrame(tick)
    }

    if (start !== value) frame = requestAnimationFrame(tick)

    return () => cancelAnimationFrame(frame)
  }, [value, duration])

  return <span className={cn('tabular-nums', className)}>{format(shown)}</span>
}
