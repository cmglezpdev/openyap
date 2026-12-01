import { memo } from 'react'
import type { CSSProperties } from 'react'
import { Panel } from '@/analytics/components/Panel'
import { rankModels } from '@/analytics/domain/breakdown'
import { shownTotal } from '@/analytics/domain/totals'
import type { Metric } from '@/analytics/domain/totals'
import type { AnalyticsView } from '@/analytics/domain/view'
import { integer, latency, metricFormat } from '@/analytics/format'
import { modelName } from '@/analytics/models'
import { Logo } from '@/components/logo'
import {
  BarList,
  BarListBody,
  BarListHeader,
  BarListItem,
  BarListValue,
} from '@/components/ui/bar-list'
import { labOf } from '@/lib/logos'
import { useFlip } from '@/lib/motion'

/** The models with their requests, latency and the metric of the chart. A press filters by one. */
export const ModelsPanel = memo(function ModelsPanel({
  view,
  metric,
  chosen,
  onPick,
}: {
  view: AnalyticsView
  metric: Metric
  chosen: string[]
  onPick: (id: string) => void
}) {
  const models = rankModels(view.models, metric)
  const { label, short } = metricFormat[metric]
  const extra = metric !== 'requests'
  const max = Math.max(0, ...models.map((model) => shownTotal(model.totals, metric) ?? 0))
  const list = useFlip<HTMLDivElement>(models.map((model) => model.id).join())

  return (
    <Panel title="Models">
      <BarList
        style={
          {
            '--columns': `22px minmax(0,1fr) repeat(${extra ? 3 : 2},minmax(64px,84px))`,
          } as CSSProperties
        }
      >
        <BarListHeader>
          <span className="col-span-2">Model</span>
          <BarListValue main={!extra}>Requests</BarListValue>
          <BarListValue>Latency</BarListValue>
          {extra && <BarListValue main>{label}</BarListValue>}
        </BarListHeader>
        <BarListBody ref={list} aria-label="Models">
          {models.map((model) => {
            const value = shownTotal(model.totals, metric)

            return (
              <BarListItem
                key={model.id}
                id={model.id}
                share={max ? (value ?? 0) / max : 0}
                pressed={chosen.includes(model.id)}
                onClick={() => onPick(model.id)}
              >
                <Logo id={labOf(model.id).id} className="size-4.5" />
                <span className="grid min-w-0">
                  <span className="truncate leading-4.25 font-medium">{modelName(model.id)}</span>
                  <span className="truncate text-[11px] leading-3.5 text-muted-foreground">
                    {model.id}
                  </span>
                </span>
                <BarListValue main={!extra}>{integer(model.totals.requests)}</BarListValue>
                <BarListValue>{model.latency === null ? '–' : latency(model.latency)}</BarListValue>
                {extra && <BarListValue main>{value === null ? '–' : short(value)}</BarListValue>}
              </BarListItem>
            )
          })}
        </BarListBody>
      </BarList>
    </Panel>
  )
})
