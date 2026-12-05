import { createContext, memo, use, useCallback, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import type { BarShapeProps, XAxisTickContentProps } from 'recharts'
import { labelledBuckets, ticksFor } from '@/analytics/domain/timeline'
import type { TimelineBucket, Unit } from '@/analytics/domain/timeline'
import { metrics } from '@/analytics/domain/totals'
import type { Metric } from '@/analytics/domain/totals'
import { metricFormat } from '@/analytics/format'
import { ChartBar, ChartContainer, ChartTip } from '@/components/ui/chart'
import type { ChartTipContent } from '@/components/ui/chart'

const plotHeight = 180
const labelHeight = 22
// The width of one character of an 11 px label.
const character = 6.3

// The hovered bar reaches the bars through context. A prop would re-render Bars with a new
// shape, and recharts would then remount every bar and leave the tooltip on a detached one.
const ActiveBar = createContext(-1)

function TimelineBar(props: BarShapeProps & { count: number }) {
  return <ChartBar {...props} active={props.index === use(ActiveBar)} />
}

type Props = {
  buckets: TimelineBucket[]
  metric: Metric
  unit: Unit
  /** Opens the days of a bar. */
  onPick: (bucket: TimelineBucket) => void
}

function tipOf(bucket: TimelineBucket, metric: Metric): ChartTipContent {
  const value = bucket.totals[metric]

  return {
    value: value === null ? 'Not recorded' : metricFormat[metric].text(value),
    label: bucket.label,
    rows: metrics.flatMap((key) => {
      const amount = bucket.totals[key]

      return key !== metric && amount
        ? [[metricFormat[key].label, metricFormat[key].short(amount)] as const]
        : []
    }),
  }
}

const Bars = memo(function Bars({
  buckets,
  metric,
  unit,
  width,
  axisWidth,
  ticks,
}: Omit<Props, 'onPick'> & { width: number; axisWidth: number; ticks: number[] }) {
  const { axis } = metricFormat[metric]
  const plot = width - axisWidth
  const byKey = new Map(buckets.map((bucket) => [bucket.key, bucket]))
  const labelled = labelledBuckets(buckets, unit, Math.max(2, Math.floor(plot / 68)))
  const data = buckets.map((bucket) => ({ key: bucket.key, value: bucket.totals[metric] ?? 0 }))

  // Keeps the first and the last label inside the plot.
  const tick = ({ x, y, payload }: XAxisTickContentProps) => {
    const bucket = byKey.get(String(payload.value))

    if (!bucket) return <g />

    const half = (bucket.tick.length * character) / 2
    const middle = Number(x)

    return (
      <text
        x={Math.min(Math.max(middle, axisWidth + half), width - half)}
        y={Number(y) + 18}
        textAnchor="middle"
        data-strong={(unit === 'hour' && bucket.startsDay && buckets.length > 24) || undefined}
      >
        {bucket.tick}
      </text>
    )
  }

  return (
    <BarChart
      width={width}
      height={plotHeight + labelHeight}
      data={data}
      margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
      barCategoryGap="12%"
      accessibilityLayer={false}
    >
      <CartesianGrid vertical={false} syncWithTicks />
      <YAxis
        width={axisWidth}
        domain={[0, ticks.at(-1) || 1]}
        ticks={ticks}
        interval={0}
        axisLine={false}
        tickLine={false}
        tickMargin={10}
        tickSize={0}
        tickFormatter={(value: number) => axis(value, ticks[1] ?? 1)}
      />
      <XAxis
        dataKey="key"
        height={labelHeight}
        ticks={labelled}
        interval={0}
        axisLine={false}
        tickLine={false}
        tickSize={0}
        tick={tick}
      />
      <Bar
        dataKey="value"
        maxBarSize={22}
        isAnimationActive={false}
        shape={(props: BarShapeProps) => <TimelineBar {...props} count={buckets.length} />}
      />
    </BarChart>
  )
})

export const TimelineChart = memo(function TimelineChart({ buckets, metric, unit, onPick }: Props) {
  const chart = useRef<HTMLDivElement | null>(null)
  const [active, setActive] = useState(-1)
  const [anchor, setAnchor] = useState<Element | null>(null)
  const [source, setSource] = useState({ buckets, metric })

  if (source.buckets !== buckets || source.metric !== metric) {
    setSource({ buckets, metric })
    setActive(-1)
    setAnchor(null)
  }

  const last = buckets.length - 1
  const pickable = unit !== 'hour' && last > 0

  const ticks = useMemo(
    () => ticksFor(Math.max(0, ...buckets.map((bucket) => bucket.totals[metric] ?? 0)), metric),
    [buckets, metric],
  )

  const axisWidth =
    Math.max(
      22,
      ...ticks.map((value) => metricFormat[metric].axis(value, ticks[1] ?? 1).length * character),
    ) + 10

  const point = useCallback((index: number) => {
    const root = chart.current

    const bar = root?.querySelector(`[data-slot="chart-bar"][data-index="${index}"]`)

    setActive(bar ? index : -1)
    setAnchor(bar ?? null)
  }, [])

  function indexAt(event: PointerEvent<HTMLElement> | React.MouseEvent<HTMLElement>): number {
    const box = event.currentTarget.getBoundingClientRect()
    const share = (event.clientX - box.left - axisWidth) / (box.width - axisWidth)

    return Math.max(0, Math.min(last, Math.floor(share * buckets.length)))
  }

  function pick(index: number) {
    const bucket = buckets[index]

    if (!bucket || !pickable) return

    point(-1)
    onPick(bucket)
  }

  function press(event: KeyboardEvent) {
    const next = {
      ArrowRight: Math.min(last, active + 1),
      ArrowLeft: active < 0 ? last : Math.max(0, active - 1),
      Home: 0,
      End: last,
    }[event.key]

    if (next !== undefined) {
      event.preventDefault()
      point(next)
    } else if (event.key === 'Enter' && active >= 0) pick(active)
  }

  const bucket = active < 0 ? undefined : buckets[active]
  const content = useMemo(() => (bucket ? tipOf(bucket, metric) : null), [bucket, metric])

  return (
    <ChartContainer
      role="group"
      tabIndex={0}
      aria-label={`${metricFormat[metric].label} by ${unit}, ${buckets.length} bars. Use the arrow keys.`}
      data-dim={active < 0 ? undefined : ''}
      className={pickable ? 'cursor-pointer' : undefined}
      onPointerMove={(event) => {
        chart.current = event.currentTarget

        const index = indexAt(event)

        if (index !== active) point(index)
      }}
      onPointerLeave={() => point(-1)}
      onFocus={(event) => {
        chart.current = event.currentTarget
      }}
      onBlur={() => point(-1)}
      onKeyDown={press}
      onClick={(event) => pick(indexAt(event))}
    >
      {(width) => (
        <>
          <ActiveBar value={active}>
            <Bars
              key={`${unit} ${buckets.length} ${buckets[0]?.key ?? ''}`}
              buckets={buckets}
              metric={metric}
              unit={unit}
              width={width}
              axisWidth={axisWidth}
              ticks={ticks}
            />
          </ActiveBar>
          <ChartTip anchor={anchor} content={content} onClose={() => point(-1)} />
          <span className="sr-only" aria-live="polite">
            {content && `${content.label}, ${content.value}`}
          </span>
        </>
      )}
    </ChartContainer>
  )
})
