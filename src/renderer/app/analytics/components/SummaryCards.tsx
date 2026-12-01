import { StatCard } from '@/analytics/components/StatCard'
import type { summarize } from '@/analytics/domain/analytics'
import type { TimelineBucket } from '@/analytics/domain/analytics.types'
import type { compactSpeakingActivity, speakingSummary } from '@/analytics/domain/activity'
import { money, number } from '@/analytics/format'

export function SummaryCards({
  summary,
  speaking,
  buckets,
  speakingBuckets,
}: {
  summary: ReturnType<typeof summarize>
  speaking: ReturnType<typeof speakingSummary>
  buckets: TimelineBucket[]
  speakingBuckets: ReturnType<typeof compactSpeakingActivity>
}) {
  return (
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4" aria-label="Usage summary">
      <StatCard title="Recorded cost" values={buckets.map((bucket) => bucket.cost)}>
        <p className="text-2xl font-semibold" data-testid="total-cost">
          {money(summary.cost)}
        </p>
        <p className="text-xs text-muted-foreground" data-testid="cost-coverage">
          {summary.count - summary.missingCosts} of {summary.count} requests with cost ·{' '}
          {summary.missingCosts} without cost
        </p>
      </StatCard>
      <StatCard title="Requests" values={buckets.map((bucket) => bucket.requests)}>
        <p className="text-2xl font-semibold" data-testid="total-requests">
          {number(summary.count)}
        </p>
      </StatCard>
      <StatCard title="Audio minutes" values={buckets.map((bucket) => bucket.minutes)}>
        <p className="text-2xl font-semibold">{number(summary.minutes)}</p>
        <p className="text-xs text-muted-foreground">
          {summary.audioCount - summary.missingDurations} of {summary.audioCount} transcriptions
          with duration
        </p>
      </StatCard>
      <StatCard title="Words" values={speakingBuckets.map((bucket) => bucket.words)}>
        <p className="text-2xl font-semibold" data-testid="total-words">
          {number(speaking.words)}
        </p>
        <p className="text-xs text-muted-foreground">
          Transcription requests only, including retries
        </p>
      </StatCard>
    </div>
  )
}
