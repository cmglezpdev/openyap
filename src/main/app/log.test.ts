import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

let directory: string

beforeEach(async () => {
  vi.resetModules()
  directory = await mkdtemp(join(tmpdir(), 'openyap-log-'))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'info').mockImplementation(() => {})
})

afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  await rm(directory, { recursive: true, force: true })
})

const lines = async (day: string): Promise<Record<string, unknown>[]> =>
  (await readFile(join(directory, `${day}.jsonl`), 'utf8'))
    .trimEnd()
    .split('\n')
    .map((line) => JSON.parse(line) as Record<string, unknown>)

test('an error writes one JSON line with its fields and still reaches the console', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T14:03:11.204Z') })

  const { log, openLog } = await import('./log')
  const error = new TypeError('disk full')

  openLog(directory, '0.9.0')
  log.error('Recording dictation history failed', error, { sessionId: 'abc' })

  expect(await lines('2026-12-16')).toEqual([
    {
      time: '2026-12-16T14:03:11.204Z',
      level: 'error',
      msg: 'Recording dictation history failed',
      version: '0.9.0',
      err: { name: 'TypeError', message: 'disk full', stack: error.stack },
      sessionId: 'abc',
    },
  ])

  expect(console.error).toHaveBeenCalledWith('Recording dictation history failed', error, {
    sessionId: 'abc',
  })
})

test('a thrown value that is not an Error is logged as its text', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T00:00:00Z') })

  const { log, openLog } = await import('./log')

  openLog(directory, '0.9.0')
  log.error('Update failed', 'offline')
  log.warn('Recovered settings', { dropped: ['theme'] })

  expect(await lines('2026-12-16')).toMatchObject([
    { level: 'error', err: { message: 'offline' } },
    { level: 'warn', msg: 'Recovered settings', dropped: ['theme'] },
  ])
})

test('before the log opens, a line only reaches the console', async () => {
  const { log } = await import('./log')

  log.info('OpenYap started', { arch: 'arm64' })

  expect(console.info).toHaveBeenCalledWith('OpenYap started', { arch: 'arm64' })
  expect(await readdir(directory)).toEqual([])
})

test('each UTC day writes its own file', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T23:59:59Z') })

  const { log, openLog } = await import('./log')

  openLog(directory, '0.9.0')
  log.info('first')
  vi.setSystemTime(new Date('2026-12-16T00:00:01Z'))
  log.info('second')

  expect((await readdir(directory)).sort()).toEqual(['2026-12-15.jsonl', '2026-12-16.jsonl'])
  expect(await lines('2026-12-16')).toMatchObject([{ msg: 'second' }])
})

test('opening the log deletes day files older than the retention and keeps the rest', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T09:00:00Z') })

  const { logLimits, openLog } = await import('./log')

  expect(logLimits.keepDays).toBe(14)

  for (const name of ['2026-12-01.jsonl', '2026-12-02.jsonl', '2026-12-15.jsonl', 'notes.txt'])
    await writeFile(join(directory, name), '')

  openLog(directory, '0.9.0')

  expect((await readdir(directory)).sort()).toEqual([
    '2026-12-02.jsonl',
    '2026-12-15.jsonl',
    'notes.txt',
  ])
})

test('a log that cannot be written never throws and still reaches the console', async () => {
  const { log, openLog } = await import('./log')
  const blocked = join(directory, 'blocked')

  await writeFile(blocked, 'not a directory')

  expect(() => {
    openLog(blocked, '0.9.0')
  }).not.toThrow()

  expect(() => {
    log.error('Update failed', new Error('offline'))
  }).not.toThrow()

  expect(console.error).toHaveBeenCalledWith('Update failed', expect.any(Error))
})
