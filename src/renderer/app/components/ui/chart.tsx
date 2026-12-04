import * as React from 'react'
import { createPortal } from 'react-dom'
import type { BarShapeProps } from 'recharts'
import { cn } from 'cn'

// Measures its width for the recharts chart that it draws. Set data-dim to dim every bar without data-on.
function ChartContainer({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<'div'>, 'children' | 'ref'> & {
  children: (width: number) => React.ReactNode
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  const [width, setWidth] = React.useState(0)

  React.useLayoutEffect(() => {
    const element = ref.current

    if (!element) return

    // A hidden page has no width, and its chart keeps the last one.
    const measure = () => setWidth((last) => element.clientWidth || last)
    const observer = new ResizeObserver(measure)

    measure()
    observer.observe(element)

    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      data-slot="chart"
      className={cn(
        'group/chart relative rounded-sm text-[11px] outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&_text]:fill-muted-foreground [&_text]:tabular-nums [&_text[data-strong]]:fill-foreground [&_.recharts-cartesian-grid_line]:stroke-foreground/7 [&_.recharts-cartesian-grid-horizontal_line:first-child]:stroke-border [&_.recharts-surface]:overflow-visible [&_.recharts-surface]:outline-none',
        className
      )}
      {...props}
    >
      {width > 0 && children(width)}
    </div>
  )
}

// A bar for the shape of a recharts Bar. It grows from the base line, and an empty one is a short dash.
function ChartBar({
  x,
  y,
  width,
  height,
  index,
  count,
  active = false,
}: BarShapeProps & { count: number; active?: boolean }) {
  const base = y + height
  const empty = height === 0
  const size = empty ? 2 : Math.max(2, height)

  return (
    <rect
      data-slot="chart-bar"
      data-index={index}
      data-on={active ? '' : undefined}
      x={x}
      width={width}
      rx={empty ? 1 : 3}
      className={cn(
        '[transition:height_520ms_var(--out)_var(--delay),y_520ms_var(--out)_var(--delay),opacity_160ms,fill_160ms] [height:var(--size)] [y:var(--top)] starting:[height:3px] starting:[y:var(--base)]',
        empty
          ? 'fill-foreground/12 data-on:fill-chart-3'
          : // The lower corners stay square, below the edge of the clip.
            'fill-chart-1 [clip-path:inset(0_0_3px)] group-data-dim/chart:not-data-on:opacity-36'
      )}
      style={
        {
          '--top': `${base - size}px`,
          '--size': `${empty ? size : size + 3}px`,
          '--base': `${base}px`,
          '--delay': `${Math.round((index / count) * 220)}ms`,
        } as React.CSSProperties
      }
    />
  )
}

type ChartTipContent = {
  value: string
  label: string
  rows?: readonly (readonly [name: string, text: string])[]
}

// One tooltip for the marks of a chart. It opens at once and glides from mark to mark.
function ChartTip({
  anchor,
  content,
  onClose,
}: {
  anchor: Element | null
  content: ChartTipContent | null
  onClose: () => void
}) {
  return anchor && content
    ? createPortal(
        <ChartTipPopup anchor={anchor} content={content} onClose={onClose} />,
        document.body
      )
    : null
}

function ChartTipPopup({
  anchor,
  content,
  onClose,
}: {
  anchor: Element
  content: ChartTipContent
  onClose: () => void
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  const close = React.useEffectEvent(onClose)

  React.useLayoutEffect(() => {
    const tip = ref.current

    if (!tip) return

    const mark = anchor.getBoundingClientRect()
    const left = mark.left + mark.width / 2 - tip.offsetWidth / 2
    const above = mark.top - tip.offsetHeight - 8
    const first = !tip.style.transform

    if (first) tip.style.transition = 'none'
    tip.style.transform = `translate(${Math.round(
      Math.max(8, Math.min(left, innerWidth - tip.offsetWidth - 8))
    )}px, ${Math.round(above < 8 ? mark.bottom + 8 : above)}px)`

    if (first) {
      void tip.offsetHeight
      tip.style.transition = ''
    }
  }, [anchor, content])

  React.useEffect(() => {
    const scrolled = () => close()

    window.addEventListener('scroll', scrolled, true)

    return () => window.removeEventListener('scroll', scrolled, true)
  }, [])

  return (
    <div
      ref={ref}
      role="presentation"
      data-slot="chart-tip"
      className="pointer-events-none fixed top-0 left-0 z-60 grid w-max max-w-65 animate-crossfade gap-px rounded-md bg-popover px-2.5 py-1.75 text-xs text-popover-foreground shadow-tooltip transition-transform duration-180 ease-smooth"
    >
      <b className="text-sm font-medium">{content.value}</b>
      <span className="text-muted-foreground">{content.label}</span>
      {content.rows && content.rows.length > 0 && (
        <dl className="mt-1.25 grid gap-px border-t pt-1.25">
          {content.rows.map(([name, text]) => (
            <div key={name} className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{name}</dt>
              <dd className="tabular-nums">{text}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}

export { ChartContainer, ChartBar, ChartTip, type ChartTipContent }
