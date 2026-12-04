import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import type { Stats } from '../src/data/stats.ts'

const round = (value: number, digits = 0) => Math.round(value * 10 ** digits) / 10 ** digits

const count = z
  .number()
  .nullable()
  .transform((v) => v ?? 0)

const kind = z.enum(['transcription', 'cleanup'])

// A dictation is one session, as in the app's Analytics: transcribing it again adds a request, not a
// dictation. Words and audio still count every transcription request, as they do in the app.
const dictation = 'coalesce(session_id,id)'

export function aggregate(db: DatabaseSync, updated: string): Stats {
  const dailyRows = z
    .array(
      z.object({
        date: z.string(),
        kind,
        n: z.number(),
        sessions: z.number(),
        w: count,
        a: count,
        cost: count,
        el: count,
      }),
    )
    .parse(
      db
        .prepare(
          `select substr(created_at,1,10) as date,kind,count(*) as n,count(distinct ${dictation}) as sessions,sum(words) as w,sum(audio_seconds) as a,sum(cost_usd) as cost,avg(elapsed_ms) as el from usage group by 1,2 order by 1`,
        )
        .all(),
    )

  const days = new Map<string, Stats['daily'][number]>()

  for (const row of dailyRows) {
    const day = days.get(row.date) ?? {
      date: row.date,
      dictations: 0,
      transcriptions: 0,
      cleanups: 0,
      words: 0,
      audioSeconds: 0,
      costUsd: 0,
      transcribeMs: null,
      cleanupMs: null,
    }

    day.costUsd = round(day.costUsd + row.cost, 4)

    if (row.kind === 'transcription') {
      day.dictations = row.sessions
      day.transcriptions = row.n
      day.words = row.w
      day.audioSeconds = round(row.a)
      day.transcribeMs = round(row.el)
    } else {
      day.cleanups = row.n
      day.cleanupMs = round(row.el)
    }

    days.set(row.date, day)
  }

  const byHourUtc = Array<number>(24).fill(0)

  const hours = z
    .array(z.object({ h: z.number().int().min(0).max(23), n: z.number() }))
    .parse(
      db
        .prepare(
          `select cast(substr(created_at,12,2) as int) as h,count(distinct ${dictation}) as n from usage where kind='transcription' group by 1`,
        )
        .all(),
    )

  for (const { h, n } of hours) byHourUtc[h] = n
  const modelRows = z
    .array(
      z.object({
        kind,
        model: z.string(),
        requests: z.number(),
        avgMs: count,
        words: count,
        costUsd: count,
      }),
    )
    .parse(
      db
        .prepare(
          `select kind,model,count(*) as requests,avg(elapsed_ms) as avgMs,sum(words) as words,sum(cost_usd) as costUsd from usage group by 1,2 order by 3 desc`,
        )
        .all(),
    )

  const models = modelRows.map((m) => ({
    ...m,
    avgMs: round(m.avgMs),
    costUsd: round(m.costUsd, 3),
  }))

  const totals = z
    .object({ dictations: z.number(), words: count, audioSeconds: count, costUsd: count })
    .parse(
      db
        .prepare(
          `select count(distinct ${dictation}) as dictations,sum(words) as words,sum(audio_seconds) as audioSeconds,(select sum(cost_usd) from usage) as costUsd from usage where kind='transcription'`,
        )
        .get(),
    )

  const { wpm } = z
    .object({ wpm: count })
    .parse(
      db
        .prepare(
          `select sum(words)/sum(audio_seconds)*60 as wpm from usage where kind='transcription' and audio_seconds>0`,
        )
        .get(),
    )

  return {
    updated: z.iso.date().parse(updated),
    totals: {
      ...totals,
      costUsd: round(totals.costUsd, 2),
      audioSeconds: round(totals.audioSeconds),
      wordsPerMinute: round(wpm),
    },
    byHourUtc,
    models,
    daily: [...days.values()],
  }
}
