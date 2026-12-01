import { memo, useState } from 'react'
import type { ReactNode } from 'react'
import { ActivityCalendar, CalendarLegend } from '@/analytics/components/ActivityCalendar'
import { Figure } from '@/analytics/components/Figure'
import { Panel } from '@/analytics/components/Panel'
import { calendarSummary } from '@/analytics/domain/activity'
import type { CalendarMetric } from '@/analytics/domain/activity'
import { rangeLabel, shortDay } from '@/analytics/domain/dates'
import type { AnalyticsView } from '@/analytics/domain/view'
import { calendarFormat, daysParts, latencyParts, plain } from '@/analytics/format'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

const calendarMetrics = ['words', 'dictations', 'minutes'] as const

function Stat({
  label,
  note,
  testId,
  children,
}: {
  label: string
  note: string
  testId?: string
  children: ReactNode
}) {
  return (
    <div className="min-w-0 border-t border-l py-3 pr-2 pl-3.5">
      <dt className="text-xs leading-4 whitespace-nowrap text-muted-foreground">{label}</dt>
      <dd
        data-testid={testId}
        className="mt-0.75 text-lg leading-6 font-semibold tracking-[-0.02em] whitespace-nowrap"
      >
        {children}
      </dd>
      <dd className="truncate text-[11px] leading-3.5 text-muted-foreground">{note}</dd>
    </div>
  )
}

/** The calendar of the last 12 months, with the numbers of the activity below it. */
export const ActivityPanel = memo(function ActivityPanel({
  view,
  onPick,
}: {
  view: AnalyticsView
  onPick: (day: string) => void
}) {
  const [metric, setMetric] = useState<CalendarMetric>('words')
  const summary = calendarSummary(view.daily, metric)
  const { streaks, range } = view
  const scope = range.preset === 'custom' ? 'in this range' : rangeLabel(range).toLowerCase()

  return (
    <Panel
      title="Activity"
      note={
        summary.total
          ? `${calendarFormat[metric].text(summary.total)} in the last 12 months`
          : 'No dictations in the last 12 months'
      }
      action={
        <ToggleGroup
          variant="segmented"
          size="xs"
          aria-label="Calendar metric"
          value={[metric]}
          onValueChange={([next]) => next && setMetric(next as CalendarMetric)}
        >
          {calendarMetrics.map((key) => (
            <ToggleGroupItem key={key} value={key}>
              {calendarFormat[key].label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      }
    >
      <ActivityCalendar
        weeks={view.weeks}
        months={view.months}
        daily={view.daily}
        today={view.today}
        metric={metric}
        selected={range.preset === 'custom' && range.from === range.to ? range.from : null}
        onPick={onPick}
      />
      <div className="mt-3 mb-3.5 flex justify-end">
        <CalendarLegend />
      </div>
      <div className="-mx-(--card-spacing) -mb-(--card-spacing) overflow-hidden border-t">
        <dl className="-mt-px -ml-px grid grid-cols-6 @max-[760px]/page:grid-cols-3">
          <Stat
            label="Current streak"
            note={streaks.current ? 'up to today' : 'nothing today'}
            testId="current-streak"
          >
            <Figure value={streaks.current} parts={daysParts} />
          </Stat>
          <Stat label="Longest streak" note="all time" testId="longest-streak">
            <Figure value={streaks.longest} parts={daysParts} />
          </Stat>
          <Stat label="Active days" note="last 12 months" testId="active-days">
            <Figure value={summary.active} parts={daysParts} />
          </Stat>
          <Stat
            label="Best day"
            note={summary.best ? calendarFormat[metric].text(summary.best.value) : 'no dictations'}
          >
            {summary.best ? shortDay(summary.best.day) : '–'}
          </Stat>
          <Stat label="Words per minute" note={scope} testId="words-per-minute">
            <Figure value={view.totals.wordsPerMinute} parts={plain} />
          </Stat>
          <Stat label="Median latency" note={scope} testId="median-latency">
            <Figure value={view.latency} parts={latencyParts} />
          </Stat>
        </dl>
      </div>
    </Panel>
  )
})
