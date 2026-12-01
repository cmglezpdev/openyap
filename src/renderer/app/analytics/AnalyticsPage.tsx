import { useEffect, useMemo, useState } from 'react'
import type { UsageEntry } from '@shared/usage'
import { Breakdown } from '@/analytics/components/Breakdown'
import { ComparisonPanel } from '@/analytics/components/ComparisonPanel'
import type { ComparisonBy } from '@/analytics/components/ComparisonPanel'
import { FiltersPanel } from '@/analytics/components/FiltersPanel'
import { Panel } from '@/analytics/components/Panel'
import { RequestsTable } from '@/analytics/components/RequestsTable'
import { SpeakingStats } from '@/analytics/components/SpeakingStats'
import { SummaryCards } from '@/analytics/components/SummaryCards'
import { TimelinePanel } from '@/analytics/components/TimelinePanel'
import type { TimelineMetric } from '@/analytics/components/TimelinePanel'
import {
  activityStreaks,
  compactActivity,
  compactSpeakingActivity,
  dailyActivity,
  speakingSummary,
  streakActivity,
} from '@/analytics/domain/activity'
import { comparison, summarize, timeline, timelineSeries } from '@/analytics/domain/analytics'
import { emptyFilters, filterRequests } from '@/analytics/domain/filters'
import type { Granularity, Metric, UsageFilters } from '@/analytics/domain/types'
import { targetBreakdown, wordsSeries } from '@/analytics/domain/words'
import { measureComputation } from '@/analytics/performance'

export function AnalyticsPage() {
  const [entries, setEntries] = useState<UsageEntry[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [filters, setFilters] = useState<UsageFilters>(emptyFilters)
  const [metric, setMetric] = useState<TimelineMetric>('requests')
  const [granularity, setGranularity] = useState<Granularity>('day')
  const [cumulative, setCumulative] = useState(false)
  const [compareBy, setCompareBy] = useState<ComparisonBy>('model')
  const [compareMetric, setCompareMetric] = useState<Metric>('requests')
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
        const buckets = timeline(selected, filters, granularity)

        const points =
          metric === 'words'
            ? wordsSeries(selected, filters, granularity)
            : timelineSeries(buckets, metric, cumulative)

        return {
          selected,
          summary: summarize(selected),
          speaking: speakingSummary(selected),
          streaks: activityStreaks(entries),
          streakSeries: streakActivity(entries),
          summaryBuckets: compactActivity(selected, filters),
          speakingBuckets: compactSpeakingActivity(selected, filters),
          points,
          missing: buckets.reduce(
            (sum, bucket) =>
              sum +
              (metric === 'cost'
                ? bucket.missingCosts
                : metric === 'minutes'
                  ? bucket.missingDurations
                  : 0),
            0,
          ),
          daily: dailyActivity(selected, filters),
          groups: comparison(selected, compareBy, compareMetric),
          apps: targetBreakdown(selected, 'app'),
          projects: targetBreakdown(selected, 'project'),
        }
      }),
    [entries, filters, metric, granularity, cumulative, compareBy, compareMetric],
  )

  useEffect(() => {
    if (loaded) performance.mark('openyap:analytics:committed')
  }, [data, loaded])

  const models = useMemo(
    () => Array.from(new Set(entries.map((entry) => entry.model))).sort(),
    [entries],
  )

  return (
    <main className="space-y-5 p-8" data-analytics-ready={loaded}>
      <h1 className="text-2xl font-semibold">Analytics</h1>
      <p className="text-sm text-muted-foreground">
        Provider requests recorded on this Mac. Costs are reported by the provider, in USD. Elapsed
        is the whole provider call, from request to full text.
      </p>
      <FiltersPanel
        filters={filters}
        models={models}
        count={data.selected.length}
        total={entries.length}
        onChange={(next) => {
          setFilters(next)
          setLimit(50)
        }}
      />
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
      <SummaryCards
        summary={data.summary}
        speaking={data.speaking}
        buckets={data.summaryBuckets}
        speakingBuckets={data.speakingBuckets}
      />
      <div className="grid gap-4 xl:grid-cols-2">
        <TimelinePanel
          points={data.points}
          metric={metric}
          granularity={granularity}
          cumulative={cumulative}
          missing={data.missing}
          hasRequests={data.selected.length > 0}
          onMetric={setMetric}
          onGranularity={setGranularity}
          onCumulative={setCumulative}
        />
        <ComparisonPanel
          groups={data.groups}
          by={compareBy}
          metric={compareMetric}
          onBy={setCompareBy}
          onMetric={setCompareMetric}
        />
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
      <SpeakingStats
        summary={data.summary}
        speaking={data.speaking}
        speakingBuckets={data.speakingBuckets}
        streaks={data.streaks}
        streakSeries={data.streakSeries}
      />
      <div className="grid gap-4 xl:grid-cols-2">
        <Breakdown title="By app" rows={data.apps} />
        <Breakdown title="By project" rows={data.projects} />
      </div>
      <RequestsTable
        entries={data.selected}
        limit={limit}
        onShowMore={() => {
          setLimit(limit + 50)
        }}
      />
    </main>
  )
}
