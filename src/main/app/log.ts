import { appendFileSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { errorMessage } from '@shared/lib/error-message'

export const logLimits = {
  /** Days of log files kept on disk, today excluded. */
  keepDays: 14,
} as const

type Level = 'info' | 'warn' | 'error'
type Fields = Record<string, unknown>

const dayMs = 24 * 60 * 60 * 1000
const dayFile = /^(\d{4}-\d{2}-\d{2})\.jsonl$/

let sink: { directory: string; version: string } | null = null

const serialize = (error: unknown): Fields =>
  error instanceof Error
    ? { name: error.name, message: error.message, stack: error.stack }
    : { message: errorMessage(error) }

// Synchronous, so the line is on disk before a crash ends the process.
function write(level: Level, msg: string, error: unknown, fields: Fields | undefined): void {
  console[level](msg, ...[error, fields].filter((value) => value !== undefined))
  if (!sink) return

  const time = new Date().toISOString()

  const line = {
    time,
    level,
    msg,
    version: sink.version,
    ...(error === undefined ? {} : { err: serialize(error) }),
    ...fields,
  }

  try {
    appendFileSync(join(sink.directory, `${time.slice(0, 10)}.jsonl`), `${JSON.stringify(line)}\n`)
  } catch (failure) {
    console.error('Writing the log failed', failure)
  }
}

/** Start writing every line to a file per UTC day in `directory`, and delete files past the retention. Until then lines only reach the console. */
export function openLog(directory: string, version: string): void {
  sink = { directory, version }

  try {
    mkdirSync(directory, { recursive: true })

    const oldest = Date.parse(new Date().toISOString().slice(0, 10)) - logLimits.keepDays * dayMs

    for (const name of readdirSync(directory)) {
      const day = dayFile.exec(name)?.[1]

      if (day && Date.parse(day) < oldest) unlinkSync(join(directory, name))
    }
  } catch (error) {
    console.error('Opening the log failed', error)
  }
}

/** The process log. Never log dictated text, prompts, transcripts or keys: counts and durations only. */
export const log = {
  info(msg: string, fields?: Fields): void {
    write('info', msg, undefined, fields)
  },
  warn(msg: string, fields?: Fields): void {
    write('warn', msg, undefined, fields)
  },
  error(msg: string, error?: unknown, fields?: Fields): void {
    write('error', msg, error, fields)
  },
}
