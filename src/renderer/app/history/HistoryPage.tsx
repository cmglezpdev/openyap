import { useRef, useState } from 'react'
import { History, SearchX } from 'lucide-react'
import { toast } from 'sonner'
import type { HistoryEntry } from '@shared/app-ipc'
import { usePage } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { dayKey, dayLabel } from './format'
import { DayLabel } from './CardParts'
import { HistoryCard } from './HistoryCard'
import { HistorySkeleton } from './HistorySkeleton'
import { HistoryToolbar } from './HistoryToolbar'
import { historyAction, useHistory } from './use-history'

export function HistoryPage() {
  const { active } = usePage()
  const data = useHistory(active)
  const [clearing, setClearing] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const groups = new Map<string, { at: number; entries: HistoryEntry[] }>()

  for (const entry of data.entries) {
    const key = dayKey(entry.startedAt)
    const group = groups.get(key)

    if (group) group.entries.push(entry)
    else groups.set(key, { at: entry.startedAt, entries: [entry] })
  }

  const filtered = Boolean(
    data.query.search || data.query.apps.length || data.query.projects.length,
  )

  async function clear() {
    setClearing(true)

    const rows = list.current?.querySelectorAll<HTMLElement>('[data-history-id]') ?? []

    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      await Promise.all(
        Array.from(rows).map(
          (row, index) =>
            row.animate(
              [
                { opacity: 1, transform: 'none' },
                { opacity: 0, transform: 'translateY(-8px) scale(.975)' },
              ],
              { duration: 240, delay: Math.min(index * 40, 160), easing: 'ease', fill: 'forwards' },
            ).finished,
        ),
      )
    }

    const ok = await historyAction(() => window.openyapApp.clearHistory())

    for (const row of rows) for (const animation of row.getAnimations()) animation.cancel()
    setClearing(false)

    if (ok) {
      data.reset()
      data.refresh()
      toast('History cleared')
    }

    return ok
  }

  return (
    <div aria-busy={clearing}>
      <HistoryToolbar {...data} active={active} onClear={clear} />
      {data.error && (
        <Alert variant="destructive">
          <AlertDescription>{data.error}</AlertDescription>
        </Alert>
      )}
      {data.warning && (
        <Alert variant="destructive">
          <AlertDescription>{data.warning}</AlertDescription>
        </Alert>
      )}
      {!data.loaded && !data.error && <HistorySkeleton />}
      {data.loaded && data.entries.length === 0 && (
        <Empty className="min-h-75">
          <EmptyHeader>
            <EmptyMedia variant="icon">{filtered ? <SearchX /> : <History />}</EmptyMedia>
            <EmptyTitle>{filtered ? 'No dictations found' : 'No dictations yet.'}</EmptyTitle>
            <EmptyDescription>
              {filtered
                ? 'Try another search or clear your filters.'
                : 'Your words will land here. Start a recording from the pill or tray.'}
            </EmptyDescription>
          </EmptyHeader>
          {filtered && (
            <EmptyContent>
              <Button variant="outline" onClick={data.reset}>
                Clear filters
              </Button>
            </EmptyContent>
          )}
        </Empty>
      )}
      <div ref={list}>
        {Array.from(groups, ([key, { at, entries }]) => (
          <section key={key} aria-label={dayLabel(at, data.now)}>
            <DayLabel>
              <h2>{dayLabel(at, data.now)}</h2>
            </DayLabel>
            <ul aria-label="Dictations">
              {entries.map((entry) => (
                <HistoryCard key={entry.id} entry={entry} now={data.now} onDeleted={data.refresh} />
              ))}
            </ul>
          </section>
        ))}
      </div>
      {data.more && (
        <Button
          variant="secondary"
          onClick={() => data.setQuery({ ...data.query, limit: data.query.limit + 50 })}
        >
          Show more
        </Button>
      )}
    </div>
  )
}
