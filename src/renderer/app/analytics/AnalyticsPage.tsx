import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from 'recharts'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart'
import type { ChartConfig } from '@/components/ui/chart'
import type { UsageEntry } from '@shared/usage'
import { comparison, summarize } from '@/analytics/domain/analytics'
import { activityStreaks, dailyActivity, speakingSummary } from '@/analytics/domain/activity'
import { datePreset } from '@/analytics/domain/dates'
import type { DatePreset } from '@/analytics/domain/dates'
import { emptyFilters, filterRequests } from '@/analytics/domain/filters'
import type { Metric, UsageFilters } from '@/analytics/domain/types'
import { measureComputation } from '@/analytics/performance'
import { targetBreakdown, wordsPerDay } from '@/analytics/domain/words'

const number = (value: number | null) =>
  value === null ? 'Unknown' : value.toLocaleString(undefined, { maximumFractionDigits: 1 })

const money = (value: number | null) => (value === null ? 'Unknown' : `$${value.toFixed(6)}`)

const config = {
  requests: { label: 'Requests', color: 'var(--chart-1)' },
  cost: { label: 'Recorded cost, USD', color: 'var(--chart-2)' },
  minutes: { label: 'Audio minutes', color: 'var(--chart-3)' },
  words: { label: 'Words', color: 'var(--chart-4)' },
  value: { label: 'Value', color: 'var(--chart-1)' },
} satisfies ChartConfig

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function SelectControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange(value: T): void
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <select
        aria-label={label}
        className="rounded-md border bg-background px-3 py-2 text-sm text-foreground"
        value={value}
        onChange={(event) => {
          const selected = options.find((option) => option.value === event.target.value)

          if (selected) onChange(selected.value)
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}

function Breakdown({ title, rows }: { title: string; rows: ReturnType<typeof targetBreakdown> }) {
  return (
    <Panel title={title}>
      <div className="max-h-64 overflow-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="pb-2">{title === 'By app' ? 'App' : 'Project'}</th>
              <th>Words</th>
              <th>Dictations</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index} className="border-t">
                <td className="py-2">{row.label}</td>
                <td>{number(row.words)}</td>
                <td>{number(row.dictations)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <p className="py-3 text-sm text-muted-foreground">No dictations in this selection.</p>
        )}
      </div>
    </Panel>
  )
}

export function AnalyticsPage() {
  const [entries, setEntries] = useState<UsageEntry[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [filters, setFilters] = useState<UsageFilters>(emptyFilters)
  const [preset, setPreset] = useState<DatePreset>('all')
  const [metric, setMetric] = useState<Metric | 'words'>('requests')
  const [limit, setLimit] = useState(50)

  useEffect(() => {
    let active = true
    let version = 0
    let timer: ReturnType<typeof setTimeout> | undefined

    async function refresh(ticket: number): Promise<void> {
      performance.mark('openyap:analytics:request')

      try {
        const reply = await window.openyapApp.listUsage()

        if (!active || ticket !== version) return

        performance.mark('openyap:analytics:received')
        if (reply.ok) {
          setEntries(reply.value)
          setLoaded(true)
          setError('')
        } else setError(reply.error)
      } catch {
        if (active && ticket === version) setError('Could not load usage')
      }
    }

    const off = window.openyapApp.onUsageChanged(() => {
      const ticket = ++version

      clearTimeout(timer)
      if (!document.hidden)
        timer = setTimeout(() => {
          void refresh(ticket)
        }, 30)
    })

    const visible = () => {
      if (!document.hidden) void refresh(++version)
    }

    document.addEventListener('visibilitychange', visible)
    void refresh(version)

    return () => {
      active = false
      off()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [])

  const data = useMemo(
    () =>
      measureComputation(() => {
        const selected = filterRequests(entries, filters)
        const daily = dailyActivity(selected, filters)
        const words = wordsPerDay(selected, filters)

        const result = {
          selected,
          summary: summarize(selected),
          speaking: speakingSummary(selected),
          streaks: activityStreaks(entries),
          daily: daily.map((day, index) => ({ ...day, words: words[index]?.words ?? 0 })),
          models: comparison(selected, 'model', metric === 'words' ? 'requests' : metric),
          apps: targetBreakdown(selected, 'app'),
          projects: targetBreakdown(selected, 'project'),
        }

        return result
      }),
    [entries, filters, metric],
  )

  useEffect(() => {
    if (loaded) performance.mark('openyap:analytics:committed')
  }, [data, loaded])

  const models = useMemo(
    () => Array.from(new Set(entries.map((entry) => entry.model))).sort(),
    [entries],
  )

  const { summary, speaking, streaks } = data

  function update(patch: Partial<UsageFilters>): void {
    setFilters((current) => ({ ...current, ...patch }))
    setLimit(50)
  }

  return (
    <main className="space-y-5 p-8" data-analytics-ready={loaded}>
      <h1 className="text-2xl font-semibold">Analytics</h1>
      <p className="text-sm text-muted-foreground">
        Provider requests recorded on this Mac. Costs are reported by the provider, in USD.
      </p>
      <div className="flex flex-wrap gap-3">
        <SelectControl
          label="Date range"
          value={preset}
          options={[
            { value: 'all', label: 'All time' },
            { value: 'today', label: 'Today' },
            { value: '7', label: 'Last 7 days' },
            { value: '30', label: 'Last 30 days' },
            { value: '90', label: 'Last 90 days' },
            { value: 'month', label: 'This month' },
          ]}
          onChange={(value) => {
            setPreset(value)
            update(datePreset(value))
          }}
        />
        <SelectControl
          label="Kind"
          value={filters.kind}
          options={[
            { value: 'all', label: 'All requests' },
            { value: 'transcription', label: 'Transcription' },
            { value: 'cleanup', label: 'Cleanup' },
          ]}
          onChange={(kind) => update({ kind })}
        />
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Models
          <select
            multiple
            aria-label="Models"
            value={filters.models}
            className="h-20 rounded-md border bg-background px-3 py-2 text-sm text-foreground"
            onChange={(event) =>
              update({ models: Array.from(event.target.selectedOptions, (option) => option.value) })
            }
          >
            {models.map((model) => (
              <option key={model}>{model}</option>
            ))}
          </select>
        </label>
        <SelectControl
          label="Cost availability"
          value={filters.costAvailability}
          options={[
            { value: 'all', label: 'All costs' },
            { value: 'known', label: 'With cost' },
            { value: 'unknown', label: 'Without cost' },
          ]}
          onChange={(costAvailability) => update({ costAvailability })}
        />
        <Button
          variant="secondary"
          className="self-end"
          onClick={() => {
            setFilters(emptyFilters())
            setPreset('all')
            setLimit(50)
          }}
        >
          Reset filters
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!loaded && !error && <p role="status">Loading usage…</p>}
      {loaded && !entries.length && (
        <p className="text-sm text-muted-foreground">
          No usage yet. Start a dictation to record your first request.
        </p>
      )}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4" aria-label="Usage summary">
        <Panel title="Recorded cost">
          <p className="text-2xl font-semibold" data-testid="total-cost">
            {money(summary.cost)}
          </p>
          <p className="text-xs text-muted-foreground" data-testid="cost-coverage">
            {summary.count - summary.missingCosts} of {summary.count} requests with cost ·{' '}
            {summary.missingCosts} without cost
          </p>
        </Panel>
        <Panel title="Requests">
          <p className="text-2xl font-semibold" data-testid="total-requests">
            {number(summary.count)}
          </p>
        </Panel>
        <Panel title="Audio minutes">
          <p className="text-2xl font-semibold">{number(summary.minutes)}</p>
          <p className="text-xs text-muted-foreground">
            {summary.audioCount - summary.missingDurations} of {summary.audioCount} transcriptions
            with duration
          </p>
        </Panel>
        <Panel title="Words">
          <p className="text-2xl font-semibold" data-testid="total-words">
            {number(speaking.words)}
          </p>
          <p className="text-xs text-muted-foreground">
            Transcription requests only, including retries
          </p>
        </Panel>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Daily timeline">
          <SelectControl<Metric | 'words'>
            label="Timeline metric"
            value={metric}
            options={[
              { value: 'requests', label: 'Requests' },
              { value: 'cost', label: 'Cost, USD' },
              { value: 'minutes', label: 'Audio minutes' },
              { value: 'words', label: 'Words' },
            ]}
            onChange={setMetric}
          />
          <ChartContainer
            config={config}
            className="mt-4 h-52 w-full aspect-auto"
            aria-label="Daily usage chart"
          >
            <LineChart data={data.daily}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="date" tickLine={false} axisLine={false} minTickGap={40} />
              <YAxis width={50} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Line
                type="monotone"
                dataKey={metric}
                stroke={`var(--color-${metric})`}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ChartContainer>
          <p className="mt-2 text-xs text-muted-foreground">
            Empty days are zero. Unknown costs and durations have no value.
          </p>
        </Panel>
        <Panel title="Model comparison">
          <ChartContainer
            config={config}
            className="h-64 w-full aspect-auto"
            aria-label="Requests or measured usage by model"
          >
            <BarChart data={data.models} layout="vertical">
              <CartesianGrid horizontal={false} />
              <XAxis type="number" />
              <YAxis
                type="category"
                dataKey="label"
                width={130}
                tickLine={false}
                axisLine={false}
              />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="value" fill="var(--color-value)" isAnimationActive={false} />
            </BarChart>
          </ChartContainer>
          <p className="mt-2 text-xs text-muted-foreground">
            {metric === 'words'
              ? 'Requests'
              : metric === 'cost'
                ? 'Recorded cost, USD'
                : metric === 'minutes'
                  ? 'Audio minutes'
                  : 'Requests'}{' '}
            by model. {data.models.reduce((sum, model) => sum + model.missing, 0)} without data for
            this metric.
          </p>
        </Panel>
      </div>
      <Panel title="Activity calendar">
        <div
          className="grid h-28 grid-flow-col grid-rows-7 auto-cols-3 gap-1 overflow-x-auto"
          aria-label="Daily activity"
        >
          {data.daily.map((day) => (
            <span
              key={day.date}
              title={`${day.date}: ${day.requests} requests`}
              aria-label={`${day.date}: ${day.requests} requests`}
              className={`size-3 rounded-sm ${day.requests ? 'bg-foreground' : 'bg-muted'}`}
              style={{ opacity: day.requests ? Math.min(1, 0.3 + day.requests / 50) : 1 }}
            />
          ))}
        </div>
      </Panel>
      <Panel title="Speaking stats">
        <div className="grid grid-cols-2 gap-4 text-sm xl:grid-cols-4">
          <p>
            {number(speaking.wordsPerMinute)} words/minute
            <br />
            <span className="text-xs text-muted-foreground">
              {speaking.measured} transcriptions with words and duration
            </span>
          </p>
          <p>{number(summary.medianLatency)} ms median latency</p>
          <p>
            {streaks.current} day current streak
            <br />
            <span className="text-xs text-muted-foreground">All history, ending today</span>
          </p>
          <p>
            {streaks.longest} day longest streak
            <br />
            <span className="text-xs text-muted-foreground">All history</span>
          </p>
        </div>
      </Panel>
      <div className="grid gap-4 xl:grid-cols-2">
        <Breakdown title="By app" rows={data.apps} />
        <Breakdown title="By project" rows={data.projects} />
      </div>
      <Panel title="Requests">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs" aria-label="Usage requests">
            <thead className="text-muted-foreground">
              <tr>
                {[
                  'Date',
                  'Kind',
                  'Provider / model',
                  'Cost, USD',
                  'Audio, s',
                  'Tokens in / out',
                  'Latency, ms',
                  'Words',
                  'App / project',
                ].map((label) => (
                  <th key={label} className="p-2">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.selected.slice(0, limit).map((entry) => (
                <tr key={entry.id} data-usage-id={entry.id} className="border-t">
                  <td className="p-2 whitespace-nowrap">
                    <time dateTime={entry.createdAt}>
                      {new Date(entry.createdAt).toLocaleString()}
                    </time>
                  </td>
                  <td className="p-2 capitalize">{entry.kind}</td>
                  <td className="p-2">
                    {entry.provider}
                    <br />
                    {entry.model}
                  </td>
                  <td className="p-2">{money(entry.costUsd)}</td>
                  <td className="p-2">{number(entry.audioSeconds)}</td>
                  <td className="p-2">
                    {number(entry.inputTokens)} / {number(entry.outputTokens)}
                  </td>
                  <td className="p-2">{number(entry.latencyMs)}</td>
                  <td className="p-2">{number(entry.words)}</td>
                  <td className="p-2">
                    {entry.target?.appName ?? 'Not pasted'}
                    {entry.target?.project && (
                      <>
                        <br />
                        {entry.target.project}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="my-3 text-xs text-muted-foreground">
          Showing {Math.min(limit, data.selected.length)} of {data.selected.length} requests. App
          and project totals count each session once, using its latest transcription.
        </p>
        {limit < data.selected.length && (
          <Button variant="secondary" onClick={() => setLimit(limit + 50)}>
            Show more
          </Button>
        )}
      </Panel>
    </main>
  )
}
