import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { keyRef } from '../shared/settings'
import { sessionId } from '../shared/session'
import { createDictation } from './dictation/dictation'
import { createHistoryActions, historyActions } from './history-actions'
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
  const db = openDatabase(directory)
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
  const actions = createHistoryActions({ history, dictation, pipeline, settings, removeAudio })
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
  expect(historyActions(row(h))).toEqual(['clean', 'transcribe'])
  await h.actions.run(h.id, action)
  expect(h.history.get(h.id)).toMatchObject({ rawText: action === 'clean' ? 'old raw' : 'new raw', finalText: 'New final.', cleanupError: null, audioPath: null, target })
  expect(h.removeAudio).toHaveBeenCalledExactlyOnceWith('kept.wav')
  expect(h.deliver).not.toHaveBeenCalled()
  expect(h.pipeline.transcribe).toHaveBeenCalledTimes(action === 'clean' ? 0 : 1)
  expect(historyActions(row(h))).toEqual([])
})

test.each(['clean', 'transcribe'] as const)('redo %s retains audio on a cleanup failure and retains a newly paid transcript', async action => {
  const h = await harness({ clean: async () => { throw new Error('cleanup unavailable') } })
  await h.actions.run(h.id, action)
  const text = action === 'clean' ? 'old raw' : 'new raw'
  expect(h.history.get(h.id)).toMatchObject({ rawText: text, finalText: text, cleanupError: 'cleanup unavailable', audioPath: 'kept.wav' })
  expect(h.removeAudio).not.toHaveBeenCalled()
  expect(h.deliver).not.toHaveBeenCalled()
})

test('a redo transcription failure preserves the previous text and does not call cleanup', async () => {
  const h = await harness({ transcribe: async () => { throw new Error('transcription unavailable') } })
  await h.actions.run(h.id, 'transcribe')
  expect(h.history.get(h.id)).toMatchObject({ rawText: 'old raw', finalText: 'old raw', cleanupError: 'transcription unavailable', audioPath: 'kept.wav' })
  expect(h.pipeline.clean).not.toHaveBeenCalled()
})

test.each([{ transcribe: async () => ' ', action: 'transcribe', error: 'No speech detected' }, { clean: async () => ' ', action: 'clean', error: 'Cleanup returned no text' }] as const)('empty redo output keeps the audio: $error', async options => {
  const h = await harness(options)
  await h.actions.run(h.id, options.action)
  expect(h.history.get(h.id)).toMatchObject({ cleanupError: options.error, audioPath: 'kept.wav' })
  expect(h.removeAudio).not.toHaveBeenCalled()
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
  const base = { id: h.id, seq: 1, startedAt: 123, audioPath: 'kept.wav', error: 'offline' }
  h.history.record(step === 'transcribing' ? { ...base, state: 'failed', step } : { ...base, state: 'failed', step, rawText: 'paid raw', finalText: 'Paid.', cleanupError: null })
  expect(historyActions(row(h))).toEqual([step === 'transcribing' ? 'retry' : 'paste'])
  await h.actions.run(h.id, step === 'transcribing' ? 'retry' : 'paste')
  await vi.waitFor(() => expect(h.history.get(h.id)?.state).toBe('delivered'))
  expect(h.deliver).toHaveBeenCalledExactlyOnceWith({ sessionId: h.id, finalText: step === 'transcribing' ? 'New final.' : 'Paid.' })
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
  expect(historyActions(row(h))).toEqual(['clean', 'transcribe'])
  expect(h.removeAudio).not.toHaveBeenCalled()
})
