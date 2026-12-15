import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react'
import { ActivityPanel } from '@/analytics/components/ActivityPanel'
import { AnalyticsSkeleton } from '@/analytics/components/AnalyticsSkeleton'
import { NoMatch, NothingRecorded } from '@/analytics/components/EmptyStates'
import { FilterChips } from '@/analytics/components/FilterChips'
import { FilterPopover } from '@/analytics/components/FilterPopover'
import { MetricStrip } from '@/analytics/components/MetricStrip'
import { ModelsPanel } from '@/analytics/components/ModelsPanel'
import { PlacesPanel } from '@/analytics/components/PlacesPanel'
import { RangePicker } from '@/analytics/components/RangePicker'
import { RequestsTable } from '@/analytics/components/RequestsTable'
import { TimelineChart } from '@/analytics/components/TimelineChart'
import { currentDay, resolveRange, shortDay } from '@/analytics/domain/dates'
import type { DateRange } from '@/analytics/domain/dates'
import { emptyFilters, filterCount, toggleFilter } from '@/analytics/domain/filters'
import type { ListFilter, UsageFilters } from '@/analytics/domain/filters'
import { prepare } from '@/analytics/domain/rows'
import type { PlaceKind } from '@/analytics/domain/rows'
import type { TimelineBucket, Unit } from '@/analytics/domain/timeline'
import type { Metric } from '@/analytics/domain/totals'
import { analyticsView } from '@/analytics/domain/view'
import { metricFormat } from '@/analytics/format'
import { measureComputation } from '@/analytics/performance'
import { PageActions, usePage } from '@/components/page'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Card, CardTitle } from '@/components/ui/card'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useUsage } from '@/lib/use-usage'

type Query = {
  range: DateRange
  /** The range to go back to after a click on a day or a bar. */
  before: DateRange | null
  filters: UsageFilters
  unit: Unit | null
}

const unitLabel: Record<Unit, string> = { hour: 'Hour', day: 'Day', week: 'Week', month: 'Month' }

export function AnalyticsPage() {
  const { entries, loaded, error } = useUsage(usePage().active)
  const [metric, setMetric] = useState<Metric>('words')

  const [query, setQuery] = useState<Query>({
    range: { preset: '30d' },
    before: null,
    filters: emptyFilters(),
    unit: null,
  })

  const today = currentDay()
  const rows = useMemo(() => prepare(entries), [entries])

  // The controls answer at once, and the charts follow when they are ready.
  const drawn = useDeferredValue(query)

  const view = useMemo(
    () => measureComputation(() => analyticsView(rows, drawn, today)),
    [rows, drawn, today],
  )

  useEffect(() => {
    if (loaded) performance.mark('openyap:analytics:committed')
  }, [view, loaded])

  const setRange = useCallback(
    (range: DateRange) => setQuery((last) => ({ ...last, range, before: null, unit: null })),
    [],
  )

  const setFilters = useCallback(
    (filters: UsageFilters) => setQuery((last) => ({ ...last, filters })),
    [],
  )

  const toggle = useCallback(
    (key: ListFilter, value: string) =>
      setQuery((last) => ({ ...last, filters: toggleFilter(last.filters, key, value) })),
    [],
  )

  // Its chip goes back to the range before.
  const zoom = useCallback(
    (from: string, to: string) =>
      setQuery((last) => ({
        ...last,
        range: { preset: 'custom', from, to: to > today ? today : to },
        before: last.before ?? last.range,
        unit: null,
      })),
    [today],
  )

  const unzoom = useCallback(
    () =>
      setQuery((last) => ({
        ...last,
        range: last.before ?? last.range,
        before: null,
        unit: null,
      })),
    [],
  )

  const pickBucket = useCallback((bucket: TimelineBucket) => zoom(bucket.from, bucket.to), [zoom])
  const pickDay = useCallback((day: string) => zoom(day, day), [zoom])
  const pickModel = useCallback((id: string) => toggle('models', id), [toggle])

  const pickPlace = useCallback(
    (kind: PlaceKind, id: string) => toggle(kind === 'app' ? 'apps' : 'projects', id),
    [toggle],
  )

  const { filters } = query

  const chosenPlaces = useMemo(
    () => ({ app: filters.apps, project: filters.projects }),
    [filters.apps, filters.projects],
  )

  if (!loaded)
    return error ? (
      <Alert variant="destructive">
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    ) : (
      <AnalyticsSkeleton />
    )

  const hasRows = view.rows.length > 0

  return (
    <div data-analytics-ready="true">
      <PageActions>
        <RangePicker
          range={query.range}
          days={resolveRange(query.range, view.first, today)}
          today={today}
          onChange={setRange}
        />
        <FilterPopover view={view} filters={filters} onChange={setFilters} />
      </PageActions>
      {error && (
        <Alert variant="destructive" className="mb-3">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <FilterChips
        view={view}
        filters={filters}
        zoomed={query.before !== null}
        onChange={setFilters}
        onUnzoom={unzoom}
        onClear={() => {
          setFilters(emptyFilters())
          if (query.before) unzoom()
        }}
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5">
        <Card size="flush" role="region" aria-label="Overview">
          <MetricStrip view={view} metric={metric} onMetric={setMetric} />
          {hasRows ? (
            <div className="px-4 pt-3 pb-3.5">
              <div className="mb-3 flex min-h-7 items-center justify-between gap-3">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5">
                  <CardTitle
                    key={`${metric} ${view.unit}`}
                    role="heading"
                    aria-level={2}
                    className="animate-crossfade"
                  >
                    {metricFormat[metric].label} by {view.unit}
                  </CardTitle>
                  {view.trimmed && view.first && (
                    <span className="text-xs text-muted-foreground">
                      First request {shortDay(view.first)}
                    </span>
                  )}
                </div>
                {view.units.length > 1 && (
                  <ToggleGroup
                    variant="segmented"
                    size="xs"
                    aria-label="Group by"
                    value={[view.unit]}
                    onValueChange={([unit]) =>
                      unit && setQuery((last) => ({ ...last, unit: unit as Unit }))
                    }
                  >
                    {view.units.map((unit) => (
                      <ToggleGroupItem key={unit} value={unit}>
                        {unitLabel[unit]}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                )}
              </div>
              <TimelineChart
                buckets={view.buckets}
                metric={metric}
                unit={view.unit}
                onPick={pickBucket}
              />
            </div>
          ) : rows.length ? (
            <NoMatch
              view={view}
              filtered={filterCount(drawn.filters) > 0}
              onReset={() => setFilters(emptyFilters())}
              onUnzoom={query.before && unzoom}
              onShowAll={() => setRange({ preset: 'all' })}
            />
          ) : (
            <NothingRecorded />
          )}
        </Card>
        <ActivityPanel view={view} onPick={pickDay} />
        {hasRows && (
          <>
            <div className="grid grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] gap-3.5 @max-[760px]/page:grid-cols-1">
              <ModelsPanel view={view} metric={metric} chosen={filters.models} onPick={pickModel} />
              <PlacesPanel view={view} chosen={chosenPlaces} onPick={pickPlace} />
            </div>
            <RequestsTable rows={view.rows} all={view.all} query={drawn} />
          </>
        )}
      </div>
    </div>
  )
}
