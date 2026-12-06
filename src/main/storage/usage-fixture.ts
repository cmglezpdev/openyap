import { openDatabase } from '@main/storage/database'
import { createHistory } from '@main/storage/history'
import { createUsage } from '@main/storage/usage'
import { sessionId } from '@shared/session'

const vocabulary =
  'the meeting about release schedule moves to next week because review comments still need answers from design and support teams please update ticket with latest numbers before we send summary customers asked for faster exports so plan a small fix then measure results on real data after that write notes for everyone who missed call today thanks all good progress'.split(
    ' ',
  )

const marker = 'zebrafish'

function dictated(words: number, seed: number): string {
  return Array.from(
    { length: words },
    (_, position) => vocabulary[(seed * 7 + position * 13) % vocabulary.length],
  ).join(' ')
}

export function seedUsage(directory: string, count = 10000) {
  const { db } = openDatabase(directory)
  const history = createHistory(db)
  const usage = createUsage(db)

  const apps = [
    { bundleId: 'com.todesktop.230313mzl4w4u92', appName: 'Cursor', project: 'OpenYap' },
    { bundleId: 'com.apple.Notes', appName: 'Notes', project: null },
    { bundleId: 'com.microsoft.VSCode', appName: 'Visual Studio Code', project: 'Website' },
    { bundleId: 'com.tinyspeck.slackmacgap', appName: 'Slack', project: null },
  ]

  let totalCost = 0
  let knownCosts = 0
  let totalWords = 0
  let markerRows = 0

  try {
    if (usage.list().length) throw new Error('Seed requires an empty usage table')

    db.exec('BEGIN')

    const start = new Date()

    start.setDate(start.getDate() - 364)
    start.setHours(9, 0, 0, 0)

    for (let index = 0; index < count; index += 2) {
      const id = sessionId.parse(crypto.randomUUID())
      const at = new Date(start)

      at.setDate(at.getDate() + Math.floor((index / count) * 365))
      at.setHours(9 + (index % 9), index % 60)

      const app = apps[Math.floor(index / 2) % apps.length]
      const target = index % 14 === 0 || !app ? null : { ...app, windowTitle: 'Seeded document' }

      if (target)
        history.record({
          id,
          seq: index,
          startedAt: at.getTime(),
          stoppedAt: at.getTime() + 1000,
          state: 'delivered',
          audioPath: 'seeded.webm',
          rawText: 'Seeded dictation',
          finalText: 'Seeded dictation.',
          cleanupError: null,
          target,
        })

      for (let call = 0; call < 2 && index + call < count; call++) {
        const words = 40 + (index % 21)
        const spoken = dictated(words, index)
        const text = index % 800 === 0 ? `${marker}${spoken.slice(spoken.indexOf(' '))}` : spoken

        const costUsd =
          (index + call) % 11 === 0
            ? null
            : call
              ? 0.00008 + (index % 7) * 0.00001
              : 0.001 + (index % 9) * 0.0001

        usage.record({
          sessionId: id,
          kind: call ? 'cleanup' : 'transcription',
          createdAt: new Date(at.getTime() + call).toISOString(),
          provider: 'gateway',
          model: call
            ? 'openai/gpt-4o-mini'
            : index % 4
              ? 'openai/whisper-1'
              : 'openai/gpt-4o-mini-transcribe',
          text: call ? `${text[0]?.toUpperCase()}${text.slice(1)}.` : text,
          elapsedMs: 180 + (index % 1900),
          audioSeconds: call ? null : 15 + (index % 45),
          inputTokens: call ? words * 2 : null,
          outputTokens: call ? words : null,
          costUsd,
          words,
        })

        if (costUsd !== null) {
          totalCost += costUsd
          knownCosts++
        }
        if (!call) totalWords += words
        if (index % 800 === 0) markerRows++
      }
    }

    db.exec('COMMIT')

    return {
      count,
      totalCost,
      knownCosts,
      totalWords,
      sessions: Math.ceil(count / 2),
      marker: { term: marker, rows: markerRows },
    }
  } finally {
    db.close()
  }
}
