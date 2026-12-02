import { Checkbox } from '@/components/ui/checkbox'
import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from 'recharts'
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart'
import type { ChartConfig } from '@/components/ui/chart'
import { Panel } from '@/analytics/components/Panel'
import { SelectControl } from '@/analytics/components/SelectControl'
import type { TimelinePoint } from '@/analytics/domain/analytics.types'
import { localDate } from '@/analytics/domain/dates'
import type { Granularity, Metric } from '@/analytics/domain/types'
import { money, number } from '@/analytics/format'

export type TimelineMetric = Metric | 'words'

const metricLabels: Record<TimelineMetric, string> = {
  requests: 'Requests',
  cost: 'Recorded cost, USD',
  minutes: 'Audio minutes',
  words: 'Words',
}

const periodNames: Record<Granularity, string> = {
  day: 'day',
  week: 'week',
  month: 'month',
  year: 'year',
}

function tick(value: string, granularity: Granularity): string {
  if (granularity === 'year') return value.slice(0, 4)

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    ...(granularity === 'month' ? { year: '2-digit' } : { day: 'numeric' }),
  }).format(localDate(value))
}

export function TimelinePanel({
  points,
  metric,
  granularity,
  cumulative,
  missing,
  hasRequests,
  onMetric,
  onGranularity,
  onCumulative,
}: {
  points: TimelinePoint[]
  metric: TimelineMetric
  granularity: Granularity
  cumulative: boolean
  missing: number
  hasRequests: boolean
  onMetric(value: TimelineMetric): void
  onGranularity(value: Granularity): void
  onCumulative(value: boolean): void
}) {
  const asLine = cumulative && metric === 'cost'

  const config = {
    value: { label: metricLabels[metric], color: 'var(--chart-1)' },
  } satisfies ChartConfig

  const axes = (
    <>
      <CartesianGrid vertical={false} />
      <XAxis
        dataKey="period"
        tickLine={false}
        axisLine={false}
        minTickGap={40}
        tickFormatter={(value: string) => tick(value, granularity)}
      />
      <YAxis
        width={metric === 'cost' ? 70 : 50}
        tickFormatter={(value: number) => (metric === 'cost' ? money(value) : number(value))}
      />
      <ChartTooltip
        content={
          <ChartTooltipContent
            labelFormatter={(_, payload) => {
              const point: unknown = payload[0]?.payload

              return point && typeof point === 'object' && 'period' in point && 'end' in point
                ? `${String(point.period)} → ${String(point.end)}`
                : ''
            }}
          />
        }
      />
    </>
  )

  return (
    <Panel title="Timeline">
      <div className="flex flex-wrap items-end gap-3">
        <SelectControl<TimelineMetric>
          label="Timeline metric"
          value={metric}
          options={[
            { value: 'requests', label: 'Requests' },
            { value: 'cost', label: 'Cost, USD' },
            { value: 'minutes', label: 'Audio minutes' },
            { value: 'words', label: 'Words' },
          ]}
          onChange={onMetric}
        />
        <SelectControl<Granularity>
          label="Group by"
          value={granularity}
          options={[
            { value: 'day', label: 'Day' },
            { value: 'week', label: 'Week' },
            { value: 'month', label: 'Month' },
            { value: 'year', label: 'Year' },
          ]}
          onChange={onGranularity}
        />
        {metric === 'cost' && (
          <label className="flex items-center gap-2 pb-2 text-xs text-muted-foreground">
            <Checkbox
              checked={cumulative}
              onCheckedChange={(checked) => {
                onCumulative(checked)
              }}
            />
            Cumulative
          </label>
        )}
      </div>
      {points.length ? (
        <ChartContainer
          config={config}
          className="analytics-chart mt-4 h-52 w-full aspect-auto"
          aria-label={`${metricLabels[metric]} by ${periodNames[granularity]}`}
        >
          {asLine ? (
            <LineChart data={points}>
              {axes}
              <Line
                type="monotone"
                dataKey="value"
                stroke="var(--color-value)"
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          ) : (
            <BarChart data={points}>
              {axes}
              <Bar dataKey="value" fill="var(--color-value)" isAnimationActive={false} />
            </BarChart>
          )}
        </ChartContainer>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">
          {hasRequests ? 'No values available for this metric.' : 'No requests in this selection.'}
        </p>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        {granularity === 'week' ? 'Weeks run from Monday to Sunday. ' : ''}
        {missing > 0
          ? `${missing} ${metric === 'cost' ? 'requests without cost' : 'audio requests without duration'}. Periods without known values have no bar.`
          : 'Periods without requests are shown as zero.'}
      </p>
    </Panel>
  )
}
