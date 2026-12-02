import { memo, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent } from 'react'
import { levels } from '@/analytics/domain/activity'
import type { CalendarMetric, DayTotals } from '@/analytics/domain/activity'
import { addDay, localDate } from '@/analytics/domain/dates'
import type { AnalyticsView } from '@/analytics/domain/view'
import { calendarFormat, fullDay } from '@/analytics/format'
import { ChartTip } from '@/components/ui/chart'
import type { ChartTipContent } from '@/components/ui/chart'
import { cn } from '@/lib/utils'

const shades = [
  'bg-foreground/6',
  'bg-foreground/24',
  'bg-foreground/44',
  'bg-foreground/68',
  'bg-foreground/94',
]

const moves: Record<string, number> = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }

export function CalendarLegend() {
  return (
    <div className="flex items-center gap-1.5 text-[11px] leading-3.5 text-muted-foreground">
      Less
      <span aria-hidden="true" className="flex gap-0.75">
        {shades.map((shade) => (
          <i key={shade} className={cn('size-2.5 rounded-[22%]', shade)} />
        ))}
      </span>
      More
    </div>
  )
}

function tipOf(day: string, days: DayTotals, metric: CalendarMetric): ChartTipContent {
  const label = fullDay(localDate(day))
  const totals = days.get(day)

  if (!totals) return { value: 'No dictations', label }

  const value = totals[metric]

  return {
    value: value === null ? 'Not recorded' : calendarFormat[metric].text(value),
    label,
    rows: (['words', 'dictations', 'minutes'] as const).flatMap((key) => {
      const amount = totals[key]

      return key === metric || amount === null
        ? []
        : [[calendarFormat[key].label, calendarFormat[key].short(amount)] as const]
    }),
  }
}

type Props = Pick<AnalyticsView, 'weeks' | 'months' | 'daily' | 'today'> & {
  metric: CalendarMetric
  selected: string | null
  onPick: (day: string) => void
}

/** A year of days, one square per day. All of them are painted. */
export const ActivityCalendar = memo(function ActivityCalendar({
  weeks,
  months,
  daily,
  today,
  metric,
  selected,
  onPick,
}: Props) {
  const grid = useRef<HTMLDivElement>(null)
  const [focus, setFocus] = useState(today)
  const [shown, setShown] = useState<Element | null>(null)
  const first = weeks[0]?.[0] ?? today
  const tabbable = focus < first || focus > today ? today : focus
  const shade = useMemo(() => levels(daily, metric), [daily, metric])
  const day = shown?.getAttribute('data-day') ?? null

  const content = useMemo(
    () => (day === null ? null : tipOf(day, daily, metric)),
    [day, daily, metric],
  )

  const cellOf = (target: EventTarget) =>
    target instanceof Element ? target.closest('[data-day]') : null

  function press(event: KeyboardEvent) {
    const move = moves[event.key]

    const next =
      move !== undefined
        ? addDay(tabbable, move)
        : { Home: first, End: today }[event.key as 'Home' | 'End']

    if (event.key === 'Enter' && daily.has(tabbable)) onPick(tabbable)
    if (next === undefined) return

    event.preventDefault()
    if (next < first || next > today) return

    setFocus(next)
    grid.current?.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus({ preventScroll: true })
  }

  const cells = useMemo(
    () =>
      weeks.map((week, column) => (
        <div key={week[0]} role="row" className="contents">
          {week.map((day) => {
            if (day > today)
              return (
                <span
                  key={day}
                  aria-hidden="true"
                  className="aspect-square rounded-[22%] inset-ring inset-ring-foreground/6"
                />
              )

            const value = daily.get(day)?.[metric] ?? 0
            const level = shade(value)

            return (
              <span
                key={day}
                role="gridcell"
                tabIndex={day === tabbable ? 0 : -1}
                data-day={day}
                data-level={level}
                aria-label={`${fullDay(localDate(day))}, ${value ? calendarFormat[metric].text(value) : 'no dictations'}`}
                className={cn(
                  // The gap between the squares is part of the target.
                  'relative aspect-square animate-crossfade rounded-[22%] transition-colors duration-260 outline-0 [animation-fill-mode:backwards] after:absolute after:-inset-[calc(var(--cell-gap)/2)] hover:z-1 hover:outline-[1.5px] hover:outline-offset-1 hover:outline-foreground focus-visible:z-1 focus-visible:outline-[1.5px] focus-visible:outline-offset-1 focus-visible:outline-foreground',
                  shades[level],
                  level > 0 && 'cursor-pointer',
                  day === selected && 'z-1 outline-[1.5px] outline-offset-1 outline-foreground',
                )}
                style={{ animationDelay: `${column * 5}ms` }}
              />
            )
          })}
        </div>
      )),
    [weeks, today, daily, metric, shade, tabbable, selected],
  )

  return (
    <div
      className="grid grid-cols-[30px_minmax(0,1fr)] gap-y-1.25 text-[11px] text-muted-foreground [--cell-gap:3px] @max-[760px]/page:[--cell-gap:2px]"
      style={{ '--weeks': weeks.length } as CSSProperties}
    >
      <div
        aria-hidden="true"
        className="col-start-2 grid h-3.5 grid-cols-[repeat(var(--weeks),minmax(0,1fr))] gap-(--cell-gap) leading-3.5 whitespace-nowrap"
      >
        {months.map(({ week, label }) => (
          <span key={week} className="row-start-1" style={{ gridColumn: `${week + 1} / span 3` }}>
            {label}
          </span>
        ))}
      </div>
      <div aria-hidden="true" className="grid grid-rows-7 gap-(--cell-gap)">
        {['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].map((name, index) => (
          <span key={index} className="my-auto flex h-0 items-center leading-none">
            {name}
          </span>
        ))}
      </div>
      <div
        ref={grid}
        role="grid"
        aria-label="Activity of the last 12 months"
        className="grid grid-flow-col grid-cols-[repeat(var(--weeks),minmax(0,1fr))] grid-rows-[repeat(7,auto)] gap-(--cell-gap)"
        onPointerOver={(event) => setShown(cellOf(event.target))}
        onPointerLeave={() => setShown(null)}
        onFocus={(event) => {
          const cell = cellOf(event.target)
          const day = cell?.getAttribute('data-day')

          // A click focuses a cell too. The arrows start from it.
          if (day) setFocus(day)
          if (event.target.matches(':focus-visible')) setShown(cell)
        }}
        onBlur={() => setShown(null)}
        onKeyDown={press}
        onClick={(event) => {
          const day = cellOf(event.target)?.getAttribute('data-day')

          if (!day || !daily.has(day)) return

          setShown(null)
          onPick(day)
        }}
      >
        {cells}
      </div>
      <ChartTip anchor={shown} content={content} onClose={() => setShown(null)} />
    </div>
  )
})
