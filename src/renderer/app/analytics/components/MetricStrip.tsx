import { memo } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  AudioLines,
  CircleDollarSign,
  TextAlignStart,
} from 'lucide-react'
import { Figure } from '@/analytics/components/Figure'
import { Sparkline } from '@/analytics/components/Sparkline'
import { daysLabel } from '@/analytics/domain/dates'
import { sparkline } from '@/analytics/domain/timeline'
import { change, metrics, shownTotal } from '@/analytics/domain/totals'
import type { Metric, Totals } from '@/analytics/domain/totals'
import type { AnalyticsView } from '@/analytics/domain/view'
import {
  clock,
  integer,
  metricFormat,
  money,
  moneyExact,
  percent,
  plural,
} from '@/analytics/format'
import { RadioGroup, RadioGroupOption } from '@/components/ui/radio-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

const icons = {
  words: TextAlignStart,
  minutes: AudioLines,
  requests: ArrowUpDown,
  cost: CircleDollarSign,
}

function note(metric: Metric, totals: Totals): string {
  const { requests, transcriptions, dictations, minutes, cost, missingCosts } = totals

  if (metric === 'requests')
    return `${integer(transcriptions)} speech, ${integer(requests - transcriptions)} cleanup`

  if (metric === 'cost') {
    if (missingCosts) return `${integer(requests - missingCosts)} of ${integer(requests)} recorded`

    if (dictations) return `${money((cost ?? 0) / dictations)} per dictation`

    return cost ? `${integer(requests)} of ${integer(requests)} recorded` : 'Nothing spent'
  }

  if (requests && !transcriptions) return 'Transcriptions only'
  if (metric === 'words') return plural(dictations, 'dictation')
  if (!dictations) return 'No audio'
  if (minutes === null) return 'Not recorded'

  return `${clock((minutes * 60) / dictations)} per dictation`
}

// Neutral on purpose: more words is not better, and more cost is not an error.
function Delta({ view, metric }: { view: AnalyticsView; metric: Metric }) {
  const before = view.previous?.[metric] ?? null
  const ratio = change(shownTotal(view.totals, metric), before)

  if (ratio === null || before === null) return null

  const Arrow = ratio >= 0 ? ArrowUp : ArrowDown
  const text = `${metricFormat[metric].short(before)} in ${daysLabel(view.before)}`

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span className="ml-auto inline-flex items-center gap-0.5 text-xs text-muted-foreground tabular-nums" />
        }
      >
        <Arrow aria-hidden="true" className="size-3" />
        <span aria-hidden="true">
          {ratio > 9.99 ? `${integer(ratio + 1)}×` : percent(Math.abs(ratio))}
        </span>
        <span className="sr-only">
          {ratio >= 0 ? 'Up' : 'Down'} {percent(Math.abs(ratio))}. {text}
        </span>
      </TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  )
}

/** The four numbers. Each one picks the metric of the chart. */
export const MetricStrip = memo(function MetricStrip({
  view,
  metric,
  onMetric,
}: {
  view: AnalyticsView
  metric: Metric
  onMetric: (metric: Metric) => void
}) {
  return (
    <RadioGroup
      aria-label="Metric of the chart"
      value={metric}
      onValueChange={(next) => onMetric(next as Metric)}
      className="marker-scope grid-cols-4 gap-0 border-b"
    >
      <span
        aria-hidden="true"
        className="marker bg-foreground/5 shadow-[inset_0_-2px_var(--foreground)]"
      />
      {metrics.map((key) => {
        const Icon = icons[key]

        return (
          <RadioGroupOption
            key={key}
            value={key}
            nativeButton
            render={<button type="button" />}
            data-metric={key}
            className="group/metric grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 px-4 pt-3.5 pb-3 text-left transition-colors duration-160 outline-0 not-first-of-type:border-l hover:bg-foreground/3 focus-visible:outline-2 focus-visible:-outline-offset-3 focus-visible:outline-ring data-checked:marker-anchor @max-[760px]/page:gap-1.5 @max-[760px]/page:px-2 @max-[760px]/page:pt-3 @max-[760px]/page:pb-2.75 @max-[760px]/page:pl-3.5"
          >
            <span className="flex items-center gap-1.5 text-sm leading-5 text-muted-foreground transition-colors duration-160 group-data-checked/metric:text-foreground">
              <Icon aria-hidden="true" className="size-3.5 @max-[760px]/page:hidden" />
              {metricFormat[key].label}
              <Delta view={view} metric={key} />
            </span>
            <span className="flex items-end justify-between gap-3">
              <span
                data-testid={`total-${key}`}
                title={key === 'cost' ? moneyExact(view.totals.cost) : undefined}
                className="text-[26px] leading-7.5 font-semibold tracking-[-0.025em] whitespace-nowrap @max-[760px]/page:text-[22px] @max-[760px]/page:leading-6.5"
              >
                <Figure value={shownTotal(view.totals, key)} parts={metricFormat[key].parts} />
              </span>
              <Sparkline points={sparkline(view.buckets, key)} />
            </span>
            <span
              data-testid={`note-${key}`}
              className="truncate text-xs leading-4 text-muted-foreground"
            >
              {note(key, view.totals)}
            </span>
          </RadioGroupOption>
        )
      })}
    </RadioGroup>
  )
})
