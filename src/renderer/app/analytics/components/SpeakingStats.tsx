import { StatCard } from '@/analytics/components/StatCard'
import type {
  activityStreaks,
  compactSpeakingActivity,
  speakingSummary,
  streakActivity,
} from '@/analytics/domain/activity'
import type { summarize } from '@/analytics/domain/analytics'
import { number } from '@/analytics/format'

export function SpeakingStats({
  summary,
  speaking,
  speakingBuckets,
  streaks,
  streakSeries,
}: {
  summary: ReturnType<typeof summarize>
  speaking: ReturnType<typeof speakingSummary>
  speakingBuckets: ReturnType<typeof compactSpeakingActivity>
  streaks: ReturnType<typeof activityStreaks>
  streakSeries: ReturnType<typeof streakActivity>
}) {
  return (
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4" aria-label="Speaking statistics">
      <StatCard
        title="Words per minute"
        values={speakingBuckets.map((bucket) => bucket.wordsPerMinute)}
      >
        <p className="text-2xl font-semibold" data-testid="words-per-minute">
          {number(speaking.wordsPerMinute)}
        </p>
        <p className="text-xs text-muted-foreground">
          {speaking.measured} of {speaking.audioCount} transcriptions with words and duration
        </p>
      </StatCard>
      <StatCard title="Median elapsed">
        <p className="text-2xl font-semibold" data-testid="median-elapsed">
          {summary.medianElapsed === null ? 'Unknown' : `${number(summary.medianElapsed)} ms`}
        </p>
        <p className="text-xs text-muted-foreground">
          {summary.knownElapsed} of {summary.count} requests with elapsed time
        </p>
      </StatCard>
      <StatCard title="Current streak" values={streakSeries.map((point) => point.current)}>
        <p className="text-2xl font-semibold">
          {streaks.current} {streaks.current === 1 ? 'day' : 'days'}
        </p>
        <p className="text-xs text-muted-foreground">All history, ending today</p>
      </StatCard>
      <StatCard title="Longest streak" values={streakSeries.map((point) => point.longest)}>
        <p className="text-2xl font-semibold">
          {streaks.longest} {streaks.longest === 1 ? 'day' : 'days'}
        </p>
        <p className="text-xs text-muted-foreground">All history</p>
      </StatCard>
    </div>
  )
}
