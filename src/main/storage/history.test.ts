import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { sessionId } from '@shared/session'
import type { Session } from '@shared/session'
import { pasteLast } from '@main/capture/paste-last'
import { createDictation } from '@main/dictation/dictation'
import { removeReleasedAudio } from '@main/history/audio-files'
import { openDatabase } from './database'
import { createHistory, recordHistory } from './history'
import { createUsage } from './usage'

const target = {
  bundleId: 'com.todesktop.230313mzl4w4u92',
  appName: 'Cursor',
  windowTitle: 'file — OpenYap — Cursor',
  project: 'OpenYap',
}

const id = () => sessionId.parse(crypto.randomUUID())

const delivered = (overrides: Partial<Extract<Session, { state: 'delivered' }>> = {}): Session => ({
  id: id(),
  seq: 1,
  startedAt: 100,
  stoppedAt: 1100,
  state: 'delivered',
  audioPath: 'kept.webm',
  rawText: 'spoken',
  finalText: 'Spoken.',
  cleanupError: null,
  target,
  ...overrides,
})

const disposals: (() => void | Promise<void>)[] = []

afterEach(async () => {
  for (const dispose of disposals.splice(0).reverse()) await dispose()
  vi.restoreAllMocks()
})

async function setup() {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-history-'))

  disposals.push(() => rm(directory, { recursive: true, force: true }))

  const { db } = openDatabase(directory)

  disposals.push(() => {
    if (db.isOpen) db.close()
  })

  return { directory, db, history: createHistory(db) }
}

test('history lists newest spoken time first, uses insertion order to break ties, and preserves delivered target and raw text', async () => {
  const { directory, history } = await setup()
  const old = delivered({ startedAt: 10 })
  const recent = delivered({ startedAt: 20, cleanupError: 'offline' })
  const tie = delivered({ startedAt: 20 })

  for (const session of [recent, old, tie]) history.record(session)
  expect(history.list(2)).toMatchObject({ rows: [{ id: tie.id }, { id: recent.id }], more: true })
  expect(history.list(3)).toMatchObject({ rows: [{}, {}, { id: old.id }], more: false })

  expect(history.get(old.id)).toMatchObject({
    target,
    rawText: 'spoken',
    finalText: 'Spoken.',
    audioPath: 'kept.webm',
  })

  expect(history.get(recent.id)).toMatchObject({ cleanupError: 'offline', audioPath: 'kept.webm' })
  expect((await stat(join(directory, 'openyap.db'))).mode & 0o777).toBe(0o600)
})

test('interrupted pipeline rows become failed after restart and an interrupted paste warns that text may have arrived', async () => {
  const { history, db, directory } = await setup()
  const states = ['transcribing', 'cleaning', 'ready', 'delivering'] as const
  const ids = states.map(() => id())

  for (const [index, state] of states.entries()) {
    const session = {
      id: ids[index] ?? id(),
      seq: index,
      startedAt: index,
      stoppedAt: index + 1000,
      state,
      audioPath: 'kept.webm',
      rawText: 'raw',
      finalText: 'Final.',
      cleanupError: 'previous cleanup failed',
    }

    history.record(session)
  }

  db.close()

  const { db: reopened, warning } = openDatabase(directory)

  disposals.push(() => reopened.close())
  expect(warning).toBeNull()

  const restarted = createHistory(reopened)

  expect(restarted.list(10).rows.map((row) => row.state)).toEqual([
    'failed',
    'failed',
    'failed',
    'failed',
  ])

  expect(restarted.get(ids[0] ?? id())).toMatchObject({
    state: 'failed',
    step: 'transcribing',
    error: 'OpenYap quit before this dictation finished',
  })

  expect(restarted.get(ids[1] ?? id())).toMatchObject({ step: 'transcribing', rawText: 'raw' })

  expect(restarted.get(ids[2] ?? id())).toMatchObject({
    step: 'delivering',
    rawText: 'raw',
    finalText: 'Final.',
    cleanupError: 'previous cleanup failed',
  })

  expect(restarted.get(ids[3] ?? id())).toMatchObject({
    step: 'delivering',
    error:
      'OpenYap quit during the paste. Check whether the text arrived before you paste it again',
  })
})

test('a corrupt database is moved aside and recreated while unrelated open errors use memory', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-corrupt-'))

  disposals.push(() => rm(directory, { recursive: true, force: true }))
  await writeFile(join(directory, 'openyap.db'), 'corrupt database bytes')

  const { db, warning } = openDatabase(directory)

  disposals.push(() => db.close())
  expect(createHistory(db).list(10).rows).toEqual([])

  const backup = (await readdir(directory)).find((name) => /^openyap.invalid-.+\.db$/.test(name))

  expect(backup).toBeDefined()

  expect(warning).toBe(
    `The history file was damaged. OpenYap kept it as ${backup} and started a new one.`,
  )

  expect(await readFile(join(directory, backup ?? ''), 'utf8')).toBe('corrupt database bytes')
  await writeFile(join(directory, 'blocked'), 'not a directory')

  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const { db: fallback, warning: fallbackWarning } = openDatabase(join(directory, 'blocked'))

  disposals.push(() => fallback.close())

  const history = createHistory(fallback)

  history.record(delivered())
  expect(history.list(10).rows).toHaveLength(1)

  expect(fallbackWarning).toMatch(
    /^OpenYap could not open the history file, so new dictations stay here only until you quit\. /,
  )

  expect(error).toHaveBeenCalledOnce()
})

test('a damaged table behind an intact header is moved aside instead of failing startup', async () => {
  const { history, db, directory } = await setup()

  history.record(delivered())
  db.close()

  const path = join(directory, 'openyap.db')
  const bytes = await readFile(path)

  bytes.fill(0xff, 4096, 8192)
  await writeFile(path, bytes)

  const { db: reopened, warning } = openDatabase(directory)

  disposals.push(() => reopened.close())
  expect(warning).toContain('was damaged')
  expect(createHistory(reopened).list(10).rows).toEqual([])

  expect((await readdir(directory)).some((name) => /^openyap.invalid-.+\.db$/.test(name))).toBe(
    true,
  )
})

test('a damaged usage page is moved aside at open and the dictations are kept', async () => {
  const { history, db, directory } = await setup()
  const usage = createUsage(db)
  const kept = delivered()

  db.exec('BEGIN')
  history.record(kept)

  for (let index = 0; index < 100; index++)
    usage.record({
      sessionId: kept.id,
      kind: 'transcription',
      createdAt: new Date().toISOString(),
      provider: 'openrouter',
      model: 'm',
      text: `USAGEMARK-${index}-${'x'.repeat(200)}`,
      elapsedMs: 1,
      audioSeconds: 1,
      inputTokens: null,
      outputTokens: null,
      costUsd: 0.1,
      words: 1,
    })

  db.exec('COMMIT')
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  db.close()

  const path = join(directory, 'openyap.db')
  const bytes = await readFile(path)
  const page = Math.floor(bytes.indexOf('USAGEMARK-50-') / 4096) * 4096

  bytes.fill(0xff, page, page + 16)
  await writeFile(path, bytes)

  const { db: reopened, warning } = openDatabase(directory)

  disposals.push(() => reopened.close())
  expect(warning).toContain('usage')
  expect(createUsage(reopened).list()).toEqual([])
  expect(createHistory(reopened).settled()).toHaveLength(1)
  expect(createHistory(reopened).get(kept.id)).toMatchObject({ rawText: 'spoken' })

  expect((await readdir(directory)).some((name) => /^openyap.invalid-.+\.db$/.test(name))).toBe(
    true,
  )
})

test('a file from a newer version is left untouched and the warning says why history is empty', async () => {
  const { history, db, directory } = await setup()
  const session = delivered()

  history.record(session)
  db.exec('PRAGMA user_version = 99')
  db.close()
  vi.spyOn(console, 'error').mockImplementation(() => {})

  const { db: memory, warning } = openDatabase(directory)

  disposals.push(() => memory.close())
  expect(createHistory(memory).list(10).rows).toEqual([])

  expect(warning).toBe(
    'OpenYap could not open the history file, so new dictations stay here only until you quit. A newer version of OpenYap wrote the history file',
  )

  const file = new DatabaseSync(join(directory, 'openyap.db'))

  disposals.push(() => file.close())
  expect(createHistory(file).get(session.id)).toMatchObject({ finalText: 'Spoken.' })
})

test('an unreadable row is skipped and the readable rows and the next page stay', async () => {
  const { history, db } = await setup()
  const sessions = [1, 2, 3].map((startedAt) => delivered({ startedAt }))

  for (const session of sessions) history.record(session)
  db.prepare('UPDATE history SET final_text = NULL WHERE started_at = 2').run()

  const error = vi.spyOn(console, 'error').mockImplementation(() => {})

  expect(history.list(2)).toMatchObject({ rows: [{ startedAt: 3 }], more: true })
  expect(history.list(3)).toMatchObject({ rows: [{ startedAt: 3 }, { startedAt: 1 }], more: false })
  expect(history.get(sessions[1]?.id ?? id())).toBeNull()
  expect(JSON.stringify(error.mock.calls)).not.toContain('spoken')
})

test('dictated apps list each app once, with its latest name', async () => {
  const { history } = await setup()

  history.record(delivered({ startedAt: 1, target: { ...target, appName: 'Old name' } }))
  history.record(delivered({ startedAt: 2 }))

  history.record(
    delivered({
      startedAt: 3,
      target: { ...target, bundleId: 'com.apple.Terminal', appName: 'Terminal' },
    }),
  )

  history.record({
    id: id(),
    seq: 1,
    startedAt: 4,
    stoppedAt: 1004,
    state: 'transcribing',
    audioPath: 'kept.webm',
  })

  expect(history.apps()).toEqual([
    { bundleId: target.bundleId, appName: 'Cursor' },
    { bundleId: 'com.apple.Terminal', appName: 'Terminal' },
  ])
})

test('startup removes only recordings whose own row released them', async () => {
  const { directory, db, history } = await setup()
  const recordings = join(directory, 'recordings')

  await removeReleasedAudio(recordings, history)
  await mkdir(recordings)

  const owned = delivered({ cleanupError: 'offline' })

  const failed = {
    id: id(),
    seq: 2,
    startedAt: 200,
    stoppedAt: 1200,
    state: 'failed',
    step: 'transcribing',
    audioPath: 'kept.webm',
    error: 'offline',
  } as const

  const released = delivered()
  const recovered = { ...failed, id: id() }

  for (const session of [owned, failed, released, recovered]) history.record(session)

  history.saveText(recovered.id, {
    rawText: 'raw',
    finalText: 'Final.',
    cleanupError: null,
  })

  db.prepare('UPDATE history SET audio_path = NULL WHERE id IN (?, ?)').run(
    released.id,
    recovered.id,
  )

  db.exec("INSERT INTO history (id, started_at, state) VALUES (NULL, 1, 'delivered')")

  const kept = [`${owned.id}.webm`, `${failed.id}.webm`, `${id()}.webm`, 'notes.webm']

  for (const name of [...kept, `${released.id}.webm`, `${recovered.id}.webm`])
    await writeFile(join(recordings, name), 'audio')
  await removeReleasedAudio(recordings, history)
  expect((await readdir(recordings)).sort()).toEqual(kept.sort())
})

test('recordings named only by a history file that was moved aside are never removed', async () => {
  const { directory, db, history } = await setup()
  const recordings = join(directory, 'recordings')

  await mkdir(recordings)

  const failed = {
    id: id(),
    seq: 1,
    startedAt: 1,
    stoppedAt: 1001,
    state: 'failed',
    step: 'transcribing',
    audioPath: 'kept.webm',
    error: 'offline',
  } as const

  history.record(failed)
  db.close()
  await writeFile(join(recordings, `${failed.id}.webm`), 'audio')
  await writeFile(join(directory, 'openyap.db'), 'corrupt database bytes')

  for (let launch = 0; launch < 2; launch++) {
    const { db: next } = openDatabase(directory)

    await removeReleasedAudio(recordings, createHistory(next))
    next.close()
  }

  expect(await readdir(recordings)).toEqual([`${failed.id}.webm`])
})

test('history keeps delivered audio and ignores recording sessions and cancelled ones without audio', async () => {
  const { history } = await setup()

  const dictation = createDictation({
    transcribe: async () => 'raw',
    clean: async () => 'Final.',
    deliver: async () => target,
  })

  disposals.push(recordHistory(dictation, history))
  dictation.start()
  expect(history.list(10).rows).toEqual([])
  dictation.cancel()
  expect(history.list(10).rows).toEqual([])
  dictation.start()
  dictation.stop('saved.webm')

  await vi.waitFor(() =>
    expect(history.list(10).rows[0]).toMatchObject({
      state: 'delivered',
      rawText: 'raw',
      target,
      audioPath: 'saved.webm',
    }),
  )
})

test('a cancelled dictation is listed once its audio is kept, and is never pasted again', async () => {
  const { history } = await setup()

  const dictation = createDictation({
    transcribe: async () => 'raw',
    clean: async () => 'Final.',
    deliver: async () => target,
  })

  disposals.push(recordHistory(dictation, history))

  const { ok, ...started } = dictation.start()

  if (!ok || !('id' in started)) throw new Error('Recording not started')

  dictation.cancel(true)
  expect(history.list(10).rows).toEqual([])
  dictation.keepAudio(started.id, 'kept.webm')

  expect(history.list(10).rows).toMatchObject([
    { id: started.id, state: 'cancelled', audioPath: 'kept.webm', rawText: null, error: null },
  ])

  history.saveTranscript(started.id, 'raw')
  expect(history.get(started.id)).toMatchObject({ state: 'cancelled', rawText: 'raw' })
  expect(history.latestText()).toBeNull()
})

test('a history write error is reported without interrupting dictation', async () => {
  const { db, history } = await setup()

  const dictation = createDictation({
    transcribe: async () => 'raw',
    clean: async () => 'Final.',
    deliver: async () => target,
  })

  disposals.push(recordHistory(dictation, history))
  db.exec('DROP TABLE history')

  const error = vi.spyOn(console, 'error').mockImplementation(() => {})

  dictation.start()
  dictation.stop('kept.webm')
  await vi.waitFor(() => expect(dictation.getState().sessions[0]?.state).toBe('delivered'))
  expect(error).toHaveBeenCalled()
})

test('latest text skips hidden, unfinished and failed-transcription rows, and breaks time ties by insertion order', async () => {
  const { history } = await setup()

  expect(history.latestText()).toBeNull()

  const old = delivered({ startedAt: 1, finalText: 'Old.' })
  const latest = delivered({ startedAt: 2, finalText: 'Latest.' })
  const hidden = delivered({ startedAt: 3, finalText: 'Hidden.' })

  for (const session of [latest, old, hidden]) history.record(session)
  history.hide(hidden.id)

  history.record({
    id: id(),
    seq: 1,
    startedAt: 4,
    stoppedAt: 1004,
    state: 'failed',
    step: 'transcribing',
    error: 'offline',
    audioPath: 'audio.webm',
  })

  history.record({
    id: id(),
    seq: 1,
    startedAt: 5,
    stoppedAt: 1005,
    state: 'ready',
    audioPath: 'audio.webm',
    rawText: 'Ready.',
    finalText: 'Ready.',
    cleanupError: null,
  })

  expect(history.latestText()).toEqual({ sessionId: latest.id, finalText: 'Latest.' })

  const failed = {
    id: id(),
    seq: 1,
    startedAt: 2,
    stoppedAt: 1002,
    state: 'failed',
    step: 'delivering',
    error: 'denied',
    audioPath: 'audio.webm',
    rawText: 'Failed.',
    finalText: 'Failed.',
    cleanupError: null,
  } as const

  history.record(failed)
  expect(history.latestText()).toEqual({ sessionId: failed.id, finalText: 'Failed.' })

  history.saveText(failed.id, {
    rawText: 'Recovered.',
    finalText: 'Recovered.',
    cleanupError: null,
  })

  expect(history.latestText()).toEqual({ sessionId: failed.id, finalText: 'Recovered.' })
  history.restore(hidden.id)
  expect(history.latestText()).toEqual({ sessionId: hidden.id, finalText: 'Hidden.' })
})

test('Paste last sends the newest visible text through the deliverer without changing history', async () => {
  const { history } = await setup()
  const deliver = vi.fn(async () => target)

  await expect(pasteLast({ history, deliver })).rejects.toThrow('No dictation to paste yet.')
  expect(deliver).not.toHaveBeenCalled()
  history.record(delivered({ startedAt: 1, finalText: 'Older.' }))

  const newest = delivered({ startedAt: 2, finalText: 'Newest.' })

  history.record(newest)

  const before = history.list(10)

  await pasteLast({ history, deliver })
  expect(deliver).toHaveBeenCalledExactlyOnceWith({ sessionId: newest.id, finalText: 'Newest.' })
  expect(history.list(10)).toEqual(before)
})
