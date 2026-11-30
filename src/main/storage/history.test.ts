import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { sessionId } from '../../shared/session'
import type { Session } from '../../shared/session'
import { createDictation } from '../dictation/dictation'
import { createCaptureController } from '../capture-controller'
import { createSettingsStore } from './settings'
import { openDatabase } from './database'
import { createHistory, recordHistory } from './history'

const target = { bundleId: 'com.todesktop.230313mzl4w4u92', appName: 'Cursor', windowTitle: 'file — OpenYap — Cursor', project: 'OpenYap' }
const id = () => sessionId.parse(crypto.randomUUID())
const delivered = (overrides: Partial<Extract<Session, { state: 'delivered' }>> = {}): Session => ({ id: id(), seq: 1, startedAt: 100, state: 'delivered', audioPath: 'kept.webm', rawText: 'spoken', finalText: 'Spoken.', cleanupError: null, target, ...overrides })
const disposals: (() => void | Promise<void>)[] = []
afterEach(async () => { for (const dispose of disposals.splice(0).reverse()) await dispose(); vi.restoreAllMocks() })
async function setup() {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-history-'))
  disposals.push(() => rm(directory, { recursive: true, force: true }))
  const db = openDatabase(directory)
  disposals.push(() => { if (db.isOpen) db.close() })
  return { directory, db, history: createHistory(db) }
}

test('history lists newest spoken time first, uses insertion order to break ties, and preserves delivered target and raw text', async () => {
  const { directory, history } = await setup()
  const old = delivered({ startedAt: 10 })
  const recent = delivered({ startedAt: 20, cleanupError: 'offline' })
  const tie = delivered({ startedAt: 20 })
  for (const session of [recent, old, tie]) history.record(session)
  expect(history.list(2).map(row => row.id)).toEqual([tie.id, recent.id])
  expect(history.get(old.id)).toMatchObject({ target, rawText: 'spoken', finalText: 'Spoken.', audioPath: null })
  expect(history.get(recent.id)).toMatchObject({ cleanupError: 'offline', audioPath: 'kept.webm' })
  expect((await stat(join(directory, 'openyap.db'))).mode & 0o777).toBe(0o600)
})

test('interrupted pipeline rows become failed after restart and an interrupted paste warns that text may have arrived', async () => {
  const { history, db, directory } = await setup()
  const states = ['transcribing', 'cleaning', 'ready', 'delivering'] as const
  const ids = states.map(() => id())
  for (const [index, state] of states.entries()) {
    const session = { id: ids[index] ?? id(), seq: index, startedAt: index, state, audioPath: 'kept.webm', rawText: 'raw', finalText: 'Final.', cleanupError: 'previous cleanup failed' }
    history.record(session)
  }
  db.close()
  const reopened = openDatabase(directory)
  disposals.push(() => reopened.close())
  const restarted = createHistory(reopened)
  expect(restarted.list(10).map(row => row.state)).toEqual(['failed', 'failed', 'failed', 'failed'])
  expect(restarted.get(ids[0] ?? id())).toMatchObject({ state: 'failed', step: 'transcribing', error: 'OpenYap quit before this dictation finished' })
  expect(restarted.get(ids[1] ?? id())).toMatchObject({ step: 'transcribing', rawText: 'raw' })
  expect(restarted.get(ids[2] ?? id())).toMatchObject({ step: 'delivering', rawText: 'raw', finalText: 'Final.', cleanupError: 'previous cleanup failed' })
  expect(restarted.get(ids[3] ?? id())).toMatchObject({ step: 'delivering', error: 'OpenYap quit during the paste. Check whether the text arrived before you paste it again' })
})

test('a corrupt database is moved aside and recreated while unrelated open errors use memory', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-corrupt-'))
  disposals.push(() => rm(directory, { recursive: true, force: true }))
  await writeFile(join(directory, 'openyap.db'), 'corrupt database bytes')
  const db = openDatabase(directory)
  disposals.push(() => db.close())
  expect(createHistory(db).list(10)).toEqual([])
  const backup = (await readdir(directory)).find(name => /^openyap.invalid-.+\.db$/.test(name))
  expect(backup).toBeDefined()
  expect(await readFile(join(directory, backup ?? ''), 'utf8')).toBe('corrupt database bytes')
  await writeFile(join(directory, 'blocked'), 'not a directory')
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const fallback = openDatabase(join(directory, 'blocked'))
  disposals.push(() => fallback.close())
  const history = createHistory(fallback)
  history.record(delivered())
  expect(history.list(10)).toHaveLength(1)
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
  const reopened = openDatabase(directory)
  disposals.push(() => reopened.close())
  expect(createHistory(reopened).list(10)).toEqual([])
  expect((await readdir(directory)).some(name => /^openyap.invalid-.+\.db$/.test(name))).toBe(true)
})

test('a retry that fails to transcribe keeps the transcript history already had', async () => {
  const { history } = await setup()
  const base = { id: id(), seq: 1, startedAt: 1, audioPath: 'kept.webm' }
  history.record({ ...base, state: 'cleaning', rawText: 'first transcript' })
  history.record({ ...base, seq: 2, state: 'transcribing' })
  history.record({ ...base, seq: 2, state: 'failed', step: 'transcribing', error: 'offline' })
  expect(history.get(base.id)).toMatchObject({ state: 'failed', rawText: 'first transcript', error: 'offline' })
  history.record({ ...base, seq: 3, state: 'cleaning', rawText: 'second transcript' })
  expect(history.get(base.id)).toMatchObject({ rawText: 'second transcript' })
})

test('history records a delivery before its audio is removed and ignores recording and cancelled sessions', async () => {
  const { directory, history } = await setup()
  const dictation = createDictation({ transcribe: async () => 'raw', clean: async () => 'Final.', deliver: async () => target })
  disposals.push(recordHistory(dictation, history))
  const settings = await createSettingsStore(directory)
  const removed: string[] = []
  const controller = createCaptureController({ dictation, settings, saveAudio: async () => 'saved.webm', removeAudio: async path => {
    expect(history.list(10)[0]).toMatchObject({ state: 'delivered', rawText: 'raw', target, audioPath: null })
    removed.push(path)
  }, sendCommand() {}, publish() {} })
  disposals.push(controller.dispose)
  dictation.start()
  expect(history.list(10)).toEqual([])
  dictation.cancel()
  expect(history.list(10)).toEqual([])
  dictation.start()
  dictation.stop('saved.webm')
  await vi.waitFor(() => expect(removed).toEqual(['saved.webm']))
})

test('a history write error is reported without interrupting dictation', async () => {
  const { db, history } = await setup()
  const dictation = createDictation({ transcribe: async () => 'raw', clean: async () => 'Final.', deliver: async () => target })
  disposals.push(recordHistory(dictation, history))
  db.exec('DROP TABLE history')
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  dictation.start()
  dictation.stop('kept.webm')
  await vi.waitFor(() => expect(dictation.getState().sessions[0]?.state).toBe('delivered'))
  expect(error).toHaveBeenCalled()
})
