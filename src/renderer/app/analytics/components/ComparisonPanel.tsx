import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart'
import type { ChartConfig } from '@/components/ui/chart'
import { Panel } from '@/analytics/components/Panel'
import { SelectControl } from '@/analytics/components/SelectControl'
import type { comparison } from '@/analytics/domain/analytics'
import type { Metric } from '@/analytics/domain/types'
import { money, number } from '@/analytics/format'

export type ComparisonBy = 'model' | 'kind'

const metricLabels: Record<Metric, string> = {
  requests: 'Requests',
  cost: 'Recorded cost, USD',
  minutes: 'Audio minutes',
}

const config = { value: { label: 'Value', color: 'var(--chart-1)' } } satisfies ChartConfig

export function ComparisonPanel({
  groups,
  by,
  metric,
  onBy,
  onMetric,
}: {
  groups: ReturnType<typeof comparison>
  by: ComparisonBy
  metric: Metric
  onBy(value: ComparisonBy): void
  onMetric(value: Metric): void
}) {
  const data = groups.flatMap((row) => (row.value === null ? [] : [{ ...row, value: row.value }]))

  return (
    <Panel title={by === 'model' ? 'Model comparison' : 'Kind comparison'}>
      <div className="flex flex-wrap items-end gap-3">
        <SelectControl<ComparisonBy>
          label="Compare by"
          value={by}
          options={[
            { value: 'model', label: 'Model' },
            { value: 'kind', label: 'Kind' },
          ]}
          onChange={onBy}
        />
        <SelectControl<Metric>
          label="Comparison metric"
          value={metric}
          options={[
            { value: 'requests', label: 'Requests' },
            { value: 'cost', label: 'Cost, USD' },
            { value: 'minutes', label: 'Audio minutes' },
          ]}
          onChange={onMetric}
        />
      </div>
      {data.length ? (
        <ChartContainer
          config={config}
          className="analytics-chart mt-4 h-52 w-full aspect-auto"
          aria-label={`${metricLabels[metric]} by ${by}`}
        >
          <BarChart data={data} layout="vertical">
            <CartesianGrid horizontal={false} />
            <XAxis
              type="number"
              tickFormatter={(value: number) => (metric === 'cost' ? money(value) : number(value))}
            />
            <YAxis
              type="category"
              dataKey="label"
              width={130}
              tickLine={false}
              axisLine={false}
              tickFormatter={(value: string) =>
                value.length > 22 ? `${value.slice(0, 20)}…` : value
              }
            />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Bar dataKey="value" fill="var(--color-value)" isAnimationActive={false} />
          </BarChart>
        </ChartContainer>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">No values available to compare.</p>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        {metricLabels[metric]} by {by}. {groups.reduce((sum, group) => sum + group.missing, 0)}{' '}
        without data for this metric.
        {groups.some((group) => group.value === null)
          ? ' Groups without known values are not shown.'
          : ''}
      </p>
    </Panel>
  )
}
