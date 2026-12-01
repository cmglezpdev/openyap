import type { ReactNode } from 'react'
import { AppWindow, Clock3, Coins, Copy, Ellipsis, WholeWord } from 'lucide-react'
import type { HistoryEntry } from '@shared/app-ipc'
import { Card, CardContent, CardFooter } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { formatCost, formatDuration } from './format'

export function HistoryCardFrame({
  top,
  children,
  footer,
  actions,
  raw = false,
  busy = false,
}: {
  top: ReactNode
  children: ReactNode
  footer: ReactNode
  actions: ReactNode
  raw?: boolean
  busy?: boolean
}) {
  return (
    <Card className="history-card" data-raw={raw} aria-busy={busy}>
      <CardContent className="history-card-content">
        <div className="history-card-top">{top}</div>
        {actions}
        {children}
      </CardContent>
      <CardFooter className="history-card-footer">{footer}</CardFooter>
    </Card>
  )
}

export function HistoryMetadata({ entry }: { entry: HistoryEntry | null }) {
  return (
    <>
      {(entry === null || entry.words !== null) && (
        <span className="history-meta" aria-label={entry ? `${entry.words} words` : undefined}>
          <WholeWord aria-hidden="true" />
          {entry ? `${entry.words} words` : <Skeleton className="h-3 w-12" />}
        </span>
      )}
      {(entry === null || entry.audioSeconds !== null) && (
        <span
          className="history-meta"
          aria-label={entry ? `${entry.audioSeconds} seconds of audio` : undefined}
        >
          <Clock3 aria-hidden="true" />
          {entry ? formatDuration(entry.audioSeconds ?? 0) : <Skeleton className="h-3 w-7" />}
        </span>
      )}
      {(entry === null || entry.costUsd !== null) && (
        <span className="history-meta" aria-label="Cost">
          <Coins aria-hidden="true" />
          {entry ? formatCost(entry.costUsd ?? 0) : <Skeleton className="h-3 w-9" />}
        </span>
      )}
      {(entry === null || entry.target !== null) && (
        <span className="history-meta history-app">
          <AppWindow aria-hidden="true" />
          <span className="truncate">
            {entry ? (
              `${entry.target?.appName}${entry.target?.project ? ` / ${entry.target.project}` : ''}`
            ) : (
              <Skeleton className="h-3 w-20" />
            )}
          </span>
        </span>
      )}
    </>
  )
}

export function ActionPlaceholders() {
  return (
    <div className="history-actions history-placeholders" aria-hidden="true">
      <Copy />
      <Ellipsis />
    </div>
  )
}
