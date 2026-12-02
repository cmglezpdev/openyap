import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

export function AnalyticsSkeleton() {
  return (
    <div role="status" aria-label="Loading usage" className="grid gap-3.5">
      <Card size="flush">
        <div className="grid grid-cols-4 border-b">
          {[0, 1, 2, 3].map((cell) => (
            <div key={cell} className="grid gap-2 px-4 pt-3.5 pb-3 not-first:border-l">
              <Skeleton className="h-4.5 w-16" />
              <Skeleton className="h-7.5 w-24" />
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div>
        <div className="px-4 pt-3 pb-3.5">
          <Skeleton className="h-60.5" />
        </div>
      </Card>
      <Card size="sm">
        <CardContent>
          <Skeleton className="h-60" />
        </CardContent>
      </Card>
    </div>
  )
}
