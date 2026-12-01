import { summarize, timeline } from '@/analytics/domain/analytics'
import type { TimelineBucket, DailyStreak } from '@/analytics/domain/analytics.types'
import { dateInput, localDate, nextDay } from '@/analytics/domain/dates'
import type { UsageFilters, UsageRecord } from '@/analytics/domain/types'

export function dailyActivity(requests: UsageRecord[], filters: UsageFilters) {
  if (requests.length) return timeline(requests, filters, 'day')
  if (!filters.from || !filters.to) return []

  const buckets: TimelineBucket[] = []

  for (let day = localDate(filters.from); day <= localDate(filters.to); day = nextDay(day)) {
    const date = dateInput(day)

    buckets.push({
      date,
      end: date,
      requests: 0,
      cost: 0,
      minutes: 0,
      missingCosts: 0,
      missingDurations: 0,
    })
  }

  return buckets
}

function compactPeriods(requests: UsageRecord[], filters: UsageFilters) {
  const days = dailyActivity(requests, filters)

  const first = days.at(0)
  const last = days.at(-1)

  if (!first || !last) return []

  const start = localDate(first.date)
  const until = nextDay(localDate(last.date))
  const boundaries: Date[] = [start]

  if (days.length === 1) {
    for (let time = start.getTime() + 3_600_000; time < until.getTime(); time += 3_600_000) {
      boundaries.push(new Date(time))
    }
  } else {
    const step = Math.ceil(days.length / 30)

    for (let index = step; index < days.length; index += step) {
      const day = days[index]

      if (day) boundaries.push(localDate(day.date))
    }
  }

  boundaries.push(until)

  const groups = boundaries.flatMap((start, index) => {
    const end = boundaries[index + 1]

    return end
      ? [{ start: start.getTime(), until: end.getTime(), rows: new Array<UsageRecord>() }]
      : []
  })

  for (const row of requests) {
    const time = new Date(row.createdAt).getTime()

    groups.find((group) => time >= group.start && time < group.until)?.rows.push(row)
  }

  return groups.map((group) => ({
    date: new Date(group.start).toISOString(),
    end: new Date(group.until - 1).toISOString(),
    rows: group.rows,
  }))
}

export function compactActivity(requests: UsageRecord[], filters: UsageFilters) {
  return compactPeriods(requests, filters).map(({ rows, date, end }): TimelineBucket => {
    const summary = summarize(rows)

    return {
      date,
      end,
      requests: summary.count,
      cost: rows.length ? summary.cost : 0,
      minutes: summary.audioCount ? summary.minutes : 0,
      missingCosts: summary.missingCosts,
      missingDurations: summary.missingDurations,
    }
  })
}

export function compactSpeakingActivity(requests: UsageRecord[], filters: UsageFilters) {
  return compactPeriods(requests, filters).map(({ rows, date, end }) => {
    const summary = speakingSummary(rows)

    return {
      date,
      end,
      words: summary.audioCount ? summary.words : 0,
      wordsPerMinute: summary.wordsPerMinute,
    }
  })
}

export function speakingSummary(requests: UsageRecord[]) {
  const audio = requests.filter((row) => row.kind === 'transcription')
  let words = 0
  let eligibleWords = 0
  let eligibleSeconds = 0
  let withWords = 0
  let measured = 0

  for (const row of audio) {
    const count = row.words ?? 0

    if (!count) continue

    withWords++
    words += count

    if (row.audioSeconds !== null && row.audioSeconds > 0 && Number.isFinite(row.audioSeconds)) {
      measured++
      eligibleWords += count
      eligibleSeconds += row.audioSeconds
    }
  }

  return {
    words: withWords ? words : null,
    wordsPerMinute: eligibleSeconds ? eligibleWords / (eligibleSeconds / 60) : null,
    audioCount: audio.length,
    withWords,
    measured,
  }
}

function dailyStreaks(requests: UsageRecord[], now: Date) {
  const today = dateInput(now)

  const days = Array.from(
    new Set(
      requests
        .filter((row) => row.kind === 'transcription')
        .map((row) => dateInput(new Date(row.createdAt)))
        .filter((date) => date <= today),
    ),
  ).sort()

  const first = days.at(0)

  if (!first) return []

  const active = new Set(days)
  const result: DailyStreak[] = []
  let longest = 0
  let run = 0
  let previous: string | undefined

  for (let day = localDate(first); dateInput(day) <= today; day = nextDay(day)) {
    const date = dateInput(day)

    const yesterday = dateInput(new Date(day.getFullYear(), day.getMonth(), day.getDate() - 1))

    if (active.has(date)) {
      run = previous === yesterday ? run + 1 : 1
      longest = Math.max(longest, run)
      previous = date
    }

    result.push({
      date,
      current: previous === date ? run : 0,
      longest,
    })
  }

  return result
}

export function activityStreaks(requests: UsageRecord[], now = new Date()) {
  const last = dailyStreaks(requests, now).at(-1)

  return { current: last?.current ?? 0, longest: last?.longest ?? 0 }
}

export function streakActivity(requests: UsageRecord[], now = new Date()) {
  const days = dailyStreaks(requests, now)
  const step = Math.ceil(days.length / 30)

  return days.filter((_, index) => (index + 1) % step === 0 || index === days.length - 1)
}
