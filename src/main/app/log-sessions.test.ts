import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createDictation } from '@main/dictation/dictation'
import { openLog } from './log'
import { logSessions } from './log-sessions'

const spoken = 'the secret plan for friday'
let directory: string

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'openyap-log-sessions-'))
  openLog(directory, '0.9.0')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'info').mockImplementation(() => {})
})

afterEach(async () => {
  vi.restoreAllMocks()
  await rm(directory, { recursive: true, force: true })
})

async function logged(): Promise<{ text: string; lines: Record<string, unknown>[] }> {
  const [file] = await readdir(directory)
  const text = file ? await readFile(join(directory, file), 'utf8') : ''

  return {
    text,
    lines: text
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>),
  }
}

function setup(clean: (rawText: string) => Promise<string> = async () => `${spoken}.`) {
  const dictation = createDictation({
    transcribe: async () => spoken,
    clean: async ({ rawText }) => clean(rawText),
    deliver: async () => ({
      bundleId: 'com.example.notes',
      appName: 'Notes',
      windowTitle: 'Private window title',
      project: null,
    }),
  })

  const off = logSessions(dictation)

  return { dictation, off }
}

test('a delivered dictation logs one line with its counts and never its text', async () => {
  const { dictation, off } = setup()

  dictation.start()
  dictation.stop('one.webm')
  await vi.waitFor(() => expect(dictation.getState().sessions[0]?.state).toBe('delivered'))
  dictation.start()
  dictation.cancel()
  off()

  const { text, lines } = await logged()

  expect(lines).toMatchObject([
    {
      level: 'info',
      msg: 'Dictation delivered',
      sessionId: dictation.getState().sessions[0]?.id,
      words: 5,
      target: { bundleId: 'com.example.notes', appName: 'Notes' },
    },
    { level: 'info', msg: 'Dictation cancelled' },
  ])

  expect(lines[0]?.recordedSeconds).toEqual(expect.any(Number))
  expect(lines[0]?.processingMs).toEqual(expect.any(Number))
  expect(text).not.toContain('secret')
  expect(text).not.toContain('Private window title')
})

test('a dictation delivered without cleanup logs a warning with the failure category, not the provider text', async () => {
  const { dictation, off } = setup(async (rawText) => {
    throw new Error(`HTTP 400: could not clean "${rawText}"`)
  })

  dictation.start()
  dictation.stop('one.webm')
  await vi.waitFor(() => expect(dictation.getState().sessions[0]?.state).toBe('delivered'))
  off()

  const { text, lines } = await logged()

  expect(lines).toMatchObject([
    {
      level: 'warn',
      msg: 'Dictation delivered without cleanup',
      failure: { reason: 'http', status: 400 },
      words: 5,
    },
  ])

  expect(text).not.toContain('secret')
})

test('a failed dictation logs an error with its step and failure category', async () => {
  const dictation = createDictation({
    transcribe: async () => {
      throw new Error(`Request timed out while sending ${spoken}`)
    },
    clean: async ({ rawText }) => rawText,
    deliver: async () => ({ bundleId: 'b', appName: 'a', windowTitle: null, project: null }),
  })

  const off = logSessions(dictation)

  dictation.start()
  dictation.stop('one.webm')
  await vi.waitFor(() => expect(dictation.getState().sessions[0]?.state).toBe('failed'))
  off()

  const { text, lines } = await logged()

  expect(lines).toMatchObject([
    {
      level: 'error',
      msg: 'Dictation failed',
      step: 'transcribing',
      failure: { reason: 'timeout', status: null },
    },
  ])

  expect(text).not.toContain('secret')
})
