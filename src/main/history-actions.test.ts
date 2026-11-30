import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { keyRef } from '../shared/settings'
import { sessionId } from '../shared/session'
import { createDictation } from './dictation/dictation'
import { createHistoryActions, availableActions } from './history-actions'
import { openDatabase } from './storage/database'
import { createHistory, recordHistory } from './storage/history'
import { createSettingsStore } from './storage/settings'
import { createYieldFocus } from './yield-focus'

const disposals: (() => void | Promise<void>)[] = []
afterEach(async () => { vi.useRealTimers(); for (const dispose of disposals.splice(0).reverse()) await dispose() })
const target = { bundleId: 'test.app', appName: 'Test', windowTitle: null, project: null }
async function harness(options: { configured?: boolean; transcribe?: () => Promise<string>; clean?: () => Promise<string> } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-actions-'))
  disposals.push(() => rm(directory, { recursive: true, force: true }))
  const { db } = openDatabase(directory)
  disposals.push(() => db.close())
  const history = createHistory(db)
  const settings = await createSettingsStore(directory)
  if (options.configured !== false) await settings.update({ models: { transcription: null, cleanup: { provider: 'gateway', baseUrl: null, keyRef: keyRef.parse(crypto.randomUUID()), model: 'cleanup' } } })
  const pipeline = { transcribe: vi.fn(options.transcribe ?? (async () => 'new raw')), clean: vi.fn(options.clean ?? (async () => 'New final.')) }
  const deliver = vi.fn(async () => target)
  const yieldFocus = vi.fn(async () => {})
  const dictation = createDictation({ ...pipeline, deliver, yieldFocus })
  disposals.push(recordHistory(dictation, history))
  const removeAudio = vi.fn(async () => {})
  const actions = createHistoryActions({ history, dictation, pipeline, settings, recordingPath: () => 'kept.wav', removeAudio })
  const id = sessionId.parse(crypto.randomUUID())
  history.record({ id, seq: 1, startedAt: 123, state: 'delivered', audioPath: 'kept.wav', rawText: 'old raw', finalText: 'old raw', cleanupError: 'offline', target })
  return { id, history, actions, pipeline, deliver, yieldFocus, removeAudio, dictation }
}

function row(h: Awaited<ReturnType<typeof harness>>) {
  const entry = h.history.get(h.id)
  if (!entry) throw new Error('Missing history row')
  return entry
}

test.each(['clean', 'transcribe'] as const)('redo %s updates history and removes audio after the row is saved without another paste', async action => {
  const h = await harness()
  h.removeAudio.mockImplementation(async () => { expect(h.history.get(h.id)).toMatchObject({ cleanupError: null, audioPath: null }) })
  expect(availableActions(row(h))).toEqual(['clean', 'transcribe'])
  await h.actions.run(h.id, action)
  expect(h.history.get(h.id)).toMatchObject({ rawText: action === 'clean' ? 'old raw' : 'new raw', finalText: 'New final.', cleanupError: null, audioPath: null, target })
  expect(h.removeAudio).toHaveBeenCalledExactlyOnceWith('kept.wav')
  expect(h.deliver).not.toHaveBeenCalled()
  expect(h.pipeline.transcribe).toHaveBeenCalledTimes(action === 'clean' ? 0 : 1)
  expect(availableActions(row(h))).toEqual([])
})

test.each(['clean', 'transcribe'] as const)('redo %s retains audio on a cleanup failure and retains a newly paid transcript', async action => {
  const h = await harness({ clean: async () => { throw new Error('cleanup unavailable') } })
  await h.actions.run(h.id, action)
  const text = action === 'clean' ? 'old raw' : 'new raw'
  expect(h.history.get(h.id)).toMatchObject({ rawText: text, finalText: text, cleanupError: 'cleanup unavailable', audioPath: 'kept.wav' })
  expect(h.removeAudio).not.toHaveBeenCalled()
  expect(h.deliver).not.toHaveBeenCalled()
})

test.each([
  { transcribe: async () => { throw new Error('transcription unavailable') }, error: 'transcription unavailable' },
  { transcribe: async () => ' ', error: 'No speech detected' },
])('a redo that fails to transcribe reports "$error" and leaves the row unchanged', async ({ transcribe, error }) => {
  const h = await harness({ transcribe })
  const before = row(h)
  await expect(h.actions.run(h.id, 'transcribe')).rejects.toThrow(error)
  expect(row(h)).toEqual(before)
  expect(before.cleanupError).toBe('offline')
  expect(h.pipeline.clean).not.toHaveBeenCalled()
  expect(h.removeAudio).not.toHaveBeenCalled()
  expect(h.actions.isBusy(h.id)).toBe(false)
})

test('empty redo cleanup output is a cleanup failure that keeps the audio', async () => {
  const h = await harness({ clean: async () => ' ' })
  await h.actions.run(h.id, 'clean')
  expect(h.history.get(h.id)).toMatchObject({ cleanupError: 'Cleanup returned no text', audioPath: 'kept.wav' })
  expect(h.removeAudio).not.toHaveBeenCalled()
})

test('retrying a row interrupted during cleanup starts from the transcript it already paid for', async () => {
  const h = await harness()
  const base = { id: h.id, seq: 1, startedAt: 123, audioPath: 'kept.wav' }
  h.history.record({ ...base, state: 'cleaning', rawText: 'paid raw' })
  h.history.record({ ...base, state: 'failed', step: 'transcribing', error: 'OpenYap quit before this dictation finished' })
  await h.actions.run(h.id, 'retry')
  await vi.waitFor(() => expect(h.history.get(h.id)?.state).toBe('delivered'))
  expect(h.pipeline.transcribe).not.toHaveBeenCalled()
  expect(h.pipeline.clean).toHaveBeenCalledExactlyOnceWith({ sessionId: h.id, rawText: 'paid raw' })
  expect(h.deliver).toHaveBeenCalledExactlyOnceWith({ sessionId: h.id, finalText: 'New final.' })
  expect(h.yieldFocus).toHaveBeenCalledOnce()
})

test('a path stored in the database never decides which file is uploaded or deleted', async () => {
  const h = await harness()
  h.history.saveRedo(h.id, { rawText: 'old raw', finalText: 'old raw', cleanupError: 'offline', audioPath: '/Users/someone/private.key' })
  await h.actions.run(h.id, 'transcribe')
  expect(h.pipeline.transcribe).toHaveBeenCalledExactlyOnceWith({ sessionId: h.id, audioPath: 'kept.wav' })
  expect(h.removeAudio).toHaveBeenCalledExactlyOnceWith('kept.wav')
})

test('redo with no cleanup model refuses without changing history or starting providers', async () => {
  const h = await harness({ configured: false })
  const before = h.history.get(h.id)
  await expect(h.actions.run(h.id, 'clean')).rejects.toThrow('Cleanup model is not configured')
  expect(h.history.get(h.id)).toEqual(before)
  expect(h.pipeline.clean).not.toHaveBeenCalled()
  expect(h.actions.isBusy(h.id)).toBe(false)
})

test('double clicking redo runs once and busy subscribers see its start and finish', async () => {
  const pending = Promise.withResolvers<string>()
  const h = await harness({ clean: () => pending.promise })
  const changes: boolean[] = []
  h.actions.subscribe(() => { changes.push(h.actions.isBusy(h.id)) })
  const run = h.actions.run(h.id, 'clean')
  expect(h.actions.isBusy(h.id)).toBe(true)
  await expect(h.actions.run(h.id, 'transcribe')).rejects.toThrow('already being processed')
  pending.resolve('Clean.')
  await run
  expect(h.pipeline.clean).toHaveBeenCalledOnce()
  expect(changes).toEqual([true, false])
})

test('actions refuse missing rows, unavailable actions, delivered success, and retry after close', async () => {
  const h = await harness()
  await expect(h.actions.run(sessionId.parse(crypto.randomUUID()), 'clean')).rejects.toThrow('not available')
  await expect(h.actions.run(h.id, 'paste')).rejects.toThrow('not available')
  await h.actions.run(h.id, 'clean')
  await expect(h.actions.run(h.id, 'clean')).rejects.toThrow('not available')
  h.history.record({ id: h.id, seq: 1, startedAt: 123, state: 'failed', step: 'transcribing', audioPath: 'kept.wav', error: 'offline' })
  await h.dictation.close()
  await expect(h.actions.run(h.id, 'retry')).rejects.toThrow('cannot be retried now')
})

test.each(['transcribing', 'delivering'] as const)('a failed %s row retries after restart, yields focus, and is delivered through the queue', async step => {
  const h = await harness()
  const id = sessionId.parse(crypto.randomUUID())
  const base = { id, seq: 1, startedAt: 123, audioPath: 'kept.wav', error: 'offline' }
  h.history.record(step === 'transcribing' ? { ...base, state: 'failed', step } : { ...base, state: 'failed', step, rawText: 'paid raw', finalText: 'Paid.', cleanupError: null })
  const failed = h.history.get(id)
  expect(failed && availableActions(failed)).toEqual([step === 'transcribing' ? 'retry' : 'paste'])
  await h.actions.run(id, step === 'transcribing' ? 'retry' : 'paste')
  await vi.waitFor(() => expect(h.history.get(id)?.state).toBe('delivered'))
  expect(h.deliver).toHaveBeenCalledExactlyOnceWith({ sessionId: id, finalText: step === 'transcribing' ? 'New final.' : 'Paid.' })
  expect(h.yieldFocus).toHaveBeenCalledOnce()
  expect(h.pipeline.transcribe).toHaveBeenCalledTimes(step === 'transcribing' ? 1 : 0)
})

test('focus hand-back hides while OpenYap is active even without a focused window, shows after it resigns, and skips external focus and background mode', async () => {
  const effects: string[] = []
  let resign = () => {}
  const yieldFocus = createYieldFocus({ background: false, active: () => true, hide: () => { effects.push('hide') }, show: () => { effects.push('show') }, onResign(listener) { resign = listener; return () => {} } })
  const pending = yieldFocus()
  expect(effects).toEqual(['hide'])
  resign()
  await pending
  expect(effects).toEqual(['hide', 'show'])
  for (const background of [false, true]) {
    await createYieldFocus({ background, active: () => background, hide: () => { effects.push('unexpected') }, show() {}, onResign: () => () => {} })()
  }
  expect(effects).toEqual(['hide', 'show'])
})

test('focus hand-back shows the windows again and refuses the paste when OpenYap stays active for one second', async () => {
  vi.useFakeTimers()
  const show = vi.fn()
  const pending = createYieldFocus({ background: false, active: () => true, hide() {}, show, onResign: () => () => {} })()
  const refused = expect(pending).rejects.toThrow('Could not return to the app you were using')
  await vi.advanceTimersByTimeAsync(999)
  expect(show).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  await refused
  expect(show).toHaveBeenCalledOnce()
})

test('an empty cleanup failure message still keeps audio and offers redo', async () => {
  const h = await harness({ clean: async () => { throw new Error('') } })
  await h.actions.run(h.id, 'clean')
  expect(h.history.get(h.id)).toMatchObject({ cleanupError: '', audioPath: 'kept.wav' })
  expect(availableActions(row(h))).toEqual(['clean', 'transcribe'])
  expect(h.removeAudio).not.toHaveBeenCalled()
})
