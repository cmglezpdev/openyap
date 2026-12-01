import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'

/** Small bars inside a metric card. They are brighter in the checked one. */
export function Sparkline({ points }: { points: number[] }) {
  const max = Math.max(...points, 0)

  return (
    <span
      aria-hidden="true"
      data-sparkline
      className="flex h-7 w-22 min-w-0 shrink items-end gap-px overflow-hidden @max-[760px]/page:hidden"
    >
      {points.map((value, index) => (
        <i
          key={index}
          className={cn(
            'h-(--size) max-w-2 min-w-px flex-1 rounded-[1px] bg-chart-4 transition-[height,background-color] duration-[420ms,160ms] ease-smooth group-data-checked/metric:bg-chart-2 starting:h-0',
            !value && 'opacity-50',
          )}
          style={
            {
              '--size': value ? `${Math.max(8, (value / max) * 100)}%` : '2px',
            } as CSSProperties
          }
        />
      ))}
    </span>
  )
}
