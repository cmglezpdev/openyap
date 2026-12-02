import { Skeleton } from '@/components/ui/skeleton'
import { ActionPlaceholders, DayLabel, HistoryCardFrame, HistoryMetadata } from './CardParts'

export function HistorySkeleton() {
  return (
    <div role="status" aria-label="Loading history" className="flex flex-col">
      <DayLabel>
        <Skeleton className="h-3 w-14" />
      </DayLabel>
      {[2, 3, 1].map((lines, index) => (
        <div key={index} className="mb-2">
          <HistoryCardFrame
            top={<Skeleton className="h-3 w-20" />}
            actions={<ActionPlaceholders />}
            footer={<HistoryMetadata entry={null} />}
          >
            <div className="flex flex-col gap-[10.475px] py-1.25">
              {Array.from({ length: lines }, (_, i) => (
                <Skeleton
                  key={i}
                  className="h-3"
                  style={{ width: i === lines - 1 ? `${55 + index * 10}%` : '96%' }}
                />
              ))}
            </div>
          </HistoryCardFrame>
        </div>
      ))}
      <span className="sr-only">Loading history</span>
    </div>
  )
}
