import { Fragment } from 'react'
import { Mic, SearchX } from 'lucide-react'
import { formatShortcut } from '@shared/hotkeys'
import type { AnalyticsView } from '@/analytics/domain/view'
import { daysLabel } from '@/analytics/domain/dates'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Kbd } from '@/components/ui/kbd'
import { useSettings } from '@/settings/settings-context'

export function NothingRecorded() {
  const toggle = useSettings().settings?.hotkeys.toggle

  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Mic />
        </EmptyMedia>
        <EmptyTitle>Nothing recorded yet</EmptyTitle>
        <EmptyDescription>
          {toggle ? (
            <>
              Press{' '}
              {formatShortcut(toggle)
                .split(' + ')
                .map((key) => (
                  <Fragment key={key}>
                    <Kbd>{key}</Kbd>{' '}
                  </Fragment>
                ))}
              in any app and talk.
            </>
          ) : (
            'Start a recording from the pill and talk.'
          )}{' '}
          Words, time and cost show here after the first dictation.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

export function NoMatch({
  view,
  filtered,
  onReset,
  onUnzoom,
  onShowAll,
}: {
  view: AnalyticsView
  filtered: boolean
  onReset: () => void
  /** Null when nothing narrowed the range. */
  onUnzoom: (() => void) | null
  onShowAll: () => void
}) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <SearchX />
        </EmptyMedia>
        <EmptyTitle>
          {filtered ? 'No request matches these filters' : 'No requests in this range'}
        </EmptyTitle>
        <EmptyDescription>
          {filtered
            ? 'Remove a filter, or look at a longer range.'
            : `Nothing on ${daysLabel(view.days)}.`}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <div className="flex gap-2">
          {filtered && (
            <Button variant="outline" onClick={onReset}>
              Reset filters
            </Button>
          )}
          {onUnzoom ? (
            <Button variant="outline" onClick={onUnzoom}>
              Back to the last range
            </Button>
          ) : (
            view.range.preset !== 'all' && (
              <Button variant="outline" onClick={onShowAll}>
                Show all time
              </Button>
            )
          )}
        </div>
      </EmptyContent>
    </Empty>
  )
}
