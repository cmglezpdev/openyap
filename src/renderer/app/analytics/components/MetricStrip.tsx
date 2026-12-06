import { money } from '@shared/money'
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
import { clock, integer, metricFormat, moneyExact, percent, plural } from '@/analytics/format'
import { MetricGroup, MetricOption } from '@/components/ui/metric'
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

function Total({ metric, totals }: { metric: Metric; totals: Totals }) {
  const total = (
    <span
      data-testid={`total-${metric}`}
      className="text-[26px] leading-7.5 font-semibold tracking-[-0.025em] whitespace-nowrap @max-[760px]/page:text-[22px] @max-[760px]/page:leading-6.5"
    >
      <Figure value={shownTotal(totals, metric)} parts={metricFormat[metric].parts} />
    </span>
  )

  if (metric !== 'cost') return total

  return (
    <Tooltip>
      <TooltipTrigger render={total} />
      <TooltipContent>{moneyExact(totals.cost)}</TooltipContent>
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
    <MetricGroup
      aria-label="Metric of the chart"
      value={metric}
      onValueChange={(next) => onMetric(next as Metric)}
      className="grid-cols-4"
    >
      {metrics.map((key) => {
        const Icon = icons[key]

        return (
          <MetricOption key={key} value={key} data-metric={key}>
            <span className="flex items-center gap-1.5 text-sm leading-5 text-muted-foreground transition-colors duration-160 group-data-checked/metric:text-foreground">
              <Icon aria-hidden="true" className="size-3.5 @max-[760px]/page:hidden" />
              {metricFormat[key].label}
              <Delta view={view} metric={key} />
            </span>
            <span className="flex items-end justify-between gap-3">
              <Total metric={key} totals={view.totals} />
              <Sparkline points={sparkline(view.buckets, key)} />
            </span>
            <span
              data-testid={`note-${key}`}
              className="truncate text-xs leading-4 text-muted-foreground"
            >
              {note(key, view.totals)}
            </span>
          </MetricOption>
        )
      })}
    </MetricGroup>
  )
})
