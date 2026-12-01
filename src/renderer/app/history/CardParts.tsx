import type { ComponentProps, ReactNode } from 'react'
import { AppWindow, AudioLines, CircleDollarSign, Copy, EllipsisVertical, Text } from 'lucide-react'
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
    <Card size="sm" variant={raw ? 'raw' : 'default'} interactive aria-busy={busy}>
      <CardContent>
        <div className="mb-1.5 flex h-4.5 items-center gap-1.5 pr-14 text-xs text-muted-foreground">
          {top}
        </div>
        {actions}
        {children}
      </CardContent>
      {footer && <CardFooter>{footer}</CardFooter>}
    </Card>
  )
}

export function DayLabel({ children }: { children: ReactNode }) {
  return (
    <div className="mt-5 mb-2 min-h-4.5 pl-0.5 text-sm/4.5 font-medium text-muted-foreground in-[section:first-child]:mt-2 in-[[role=status]]:mt-2">
      {children}
    </div>
  )
}

function Meta(props: ComponentProps<'span'>) {
  return (
    <span
      {...props}
      className="inline-flex min-w-0 items-center gap-1.25 text-xs whitespace-nowrap text-muted-foreground tabular-nums *:[svg]:size-3.25 *:[svg]:shrink-0 *:[svg]:opacity-80"
    />
  )
}

export function HistoryMetadata({ entry }: { entry: HistoryEntry | null }) {
  return (
    <>
      {(entry === null || entry.words !== null) && (
        <Meta aria-label={entry ? `${entry.words} words` : undefined}>
          <Text aria-hidden="true" />
          {entry ? `${entry.words} words` : <Skeleton className="h-3 w-12" />}
        </Meta>
      )}
      {(entry === null || entry.audioSeconds !== null) && (
        <Meta aria-label={entry ? `${entry.audioSeconds} seconds of audio` : undefined}>
          <AudioLines aria-hidden="true" />
          {entry ? formatDuration(entry.audioSeconds ?? 0) : <Skeleton className="h-3 w-7" />}
        </Meta>
      )}
      {(entry === null || entry.costUsd !== null) && (
        <Meta aria-label="Cost">
          <CircleDollarSign aria-hidden="true" />
          {entry ? formatCost(entry.costUsd ?? 0) : <Skeleton className="h-3 w-9" />}
        </Meta>
      )}
      {(entry === null || entry.target !== null) && (
        <Meta>
          <AppWindow aria-hidden="true" />
          <span className="max-w-45 truncate">
            {entry ? (
              `${entry.target?.appName}${entry.target?.project ? ` / ${entry.target.project}` : ''}`
            ) : (
              <Skeleton className="h-3 w-20" />
            )}
          </span>
        </Meta>
      )}
    </>
  )
}

export function ActionPlaceholders() {
  return (
    <div
      className="absolute top-2 right-2 flex gap-4 p-1.75 opacity-45 *:size-4"
      aria-hidden="true"
    >
      <Copy />
      <EllipsisVertical />
    </div>
  )
}
