import { Skeleton } from '@/components/ui/skeleton'
import { ActionPlaceholders, HistoryCardFrame, HistoryMetadata } from './CardParts'

export function HistorySkeleton() {
  return (
    <div role="status" aria-label="Loading history" className="history-loading">
      <div className="history-day">
        <Skeleton className="h-3 w-14" />
      </div>
      {[2, 3, 1].map((lines, index) => (
        <HistoryCardFrame
          key={index}
          top={<Skeleton className="h-3 w-20" />}
          actions={<ActionPlaceholders />}
          footer={<HistoryMetadata entry={null} />}
        >
          <div className="history-body history-skeleton-lines">
            {Array.from({ length: lines }, (_, i) => (
              <Skeleton
                key={i}
                className="h-3"
                style={{ width: i === lines - 1 ? `${55 + index * 10}%` : '96%' }}
              />
            ))}
          </div>
        </HistoryCardFrame>
      ))}
      <span className="sr-only">Loading history</span>
    </div>
  )
}
