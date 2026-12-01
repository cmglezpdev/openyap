import type { UsageRecord } from '@shared/usage'

/**
 * A total is null when there are requests to measure and none of them has the value. Without
 * requests it is 0. Words, audio and dictations come from transcriptions only.
 */
export type Totals = {
  requests: number
  transcriptions: number
  dictations: number
  words: number | null
  missingWords: number
  minutes: number | null
  missingDurations: number
  cost: number | null
  missingCosts: number
  wordsPerMinute: number | null
}

export type Metric = 'words' | 'minutes' | 'requests' | 'cost'

export const metrics: readonly Metric[] = ['words', 'minutes', 'requests', 'cost']

export function totals(rows: readonly UsageRecord[]): Totals {
  let transcriptions = 0
  let words = 0
  let missingWords = 0
  let seconds = 0
  let missingDurations = 0
  let cost = 0
  let missingCosts = 0
  let spokenWords = 0
  let spokenSeconds = 0
  const sessions = new Set<string | number>()

  for (const row of rows) {
    if (row.costUsd === null) missingCosts++
    else cost += row.costUsd

    if (row.kind !== 'transcription') continue

    transcriptions++
    // A session counts once. A request without one counts alone.
    sessions.add(row.sessionId ?? row.id)

    if (row.words === null) missingWords++
    else words += row.words

    if (row.audioSeconds === null) missingDurations++
    else seconds += row.audioSeconds

    if (row.words && row.audioSeconds) {
      spokenWords += row.words
      spokenSeconds += row.audioSeconds
    }
  }

  const known = (value: number, count: number, missing: number) =>
    count && count === missing ? null : value

  return {
    requests: rows.length,
    transcriptions,
    dictations: sessions.size,
    words: known(words, transcriptions, missingWords),
    missingWords,
    minutes: known(seconds / 60, transcriptions, missingDurations),
    missingDurations,
    cost: known(cost, rows.length, missingCosts),
    missingCosts,
    wordsPerMinute: spokenSeconds ? spokenWords / (spokenSeconds / 60) : null,
  }
}

/** The median of the known latencies, or null. */
export function medianLatency(rows: readonly UsageRecord[]): number | null {
  const values = rows
    .flatMap((row) => (row.elapsedMs === null ? [] : [row.elapsedMs]))
    .sort((a, b) => a - b)

  const middle = Math.floor(values.length / 2)
  const upper = values[middle]

  if (upper === undefined) return null

  return values.length % 2 ? upper : ((values[middle - 1] ?? upper) + upper) / 2
}

/** A total for a card: null also when every request is a cleanup, which has no words or audio. */
export function shownTotal(value: Totals, metric: Metric): number | null {
  const spoken = metric === 'words' || metric === 'minutes'

  return spoken && value.requests && !value.transcriptions ? null : value[metric]
}

/** The change from before as a ratio, or null when there is nothing to compare with. */
export function change(now: number | null, before: number | null): number | null {
  return now === null || !before ? null : now / before - 1
}
