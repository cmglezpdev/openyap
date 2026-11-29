import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { keyRef } from '../shared/settings'
import { createCaptureController, noticeLifetimeMs } from './capture-controller'
import type { PillSnapshot } from './capture-controller'
import { removeAudio } from './audio-files'
import { createDictation } from './dictation/dictation'
import { createSettingsStore } from './storage/settings'

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  vi.useRealTimers()
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

async function harness(options: { configured?: boolean; transcriptionError?: string; cleanupError?: string; deliveryError?: string } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-notices-'))
  const settings = await createSettingsStore(directory)
  const config = { provider: 'gateway', baseUrl: null, keyRef: keyRef.parse(crypto.randomUUID()), model: 'model' } as const
  if (options.configured !== false) await settings.update({ models: { transcription: config, cleanup: config } })
  const dictation = createDictation({
    transcribe: async () => { if (options.transcriptionError) throw new Error(options.transcriptionError); return 'Raw transcript.' },
    clean: async () => { if (options.cleanupError) throw new Error(options.cleanupError); return 'Cleaned transcript.' },
    deliver: async () => { if (options.deliveryError) throw new Error(options.deliveryError); return { bundleId: 'test.app', appName: 'Test', windowTitle: null, project: null } },
  })
  const snapshots: PillSnapshot[] = []
  const sendCommand = vi.fn()
  const deleteAudio = vi.fn(removeAudio)
  const saveAudio = vi.fn(async () => { const path = join(directory, 'audio.webm'); await writeFile(path, 'audio'); return path })
  const controller = createCaptureController({ dictation, settings, saveAudio, removeAudio: deleteAudio, sendCommand, publish: snapshot => { snapshots.push(structuredClone(snapshot)) } })
  cleanups.push(async () => { controller.dispose(); await rm(directory, { recursive: true, force: true }) })
  return {
    controller, dictation, settings, config, snapshots, sendCommand, saveAudio, deleteAudio,
    path: join(directory, 'audio.webm'),
    async record() {
      controller.toggle()
      const session = dictation.getState().sessions.at(-1)
      if (!session) throw new Error('Missing recording')
      controller.toggle()
      await controller.captureFinished({ id: session.id, audio: new Uint8Array([1]), mimeType: 'audio/webm;codecs=opus' })
      await vi.waitFor(() => expect(['delivered', 'failed'].includes(dictation.getState().sessions.at(-1)?.state ?? '')).toBe(true))
    },
  }
}

test('an unconfigured transcription rejects toggle, starts no session, and shows the setup notice', async () => {
  const h = await harness({ configured: false })
  vi.useFakeTimers()
  expect(h.controller.toggle()).toBe(false)
  expect(h.dictation.getState().sessions).toEqual([])
  expect(h.sendCommand).not.toHaveBeenCalled()
  expect(h.snapshots.at(-1)).toMatchObject({ configured: false, notice: { kind: 'setup', message: 'Set up a transcription API key in Settings first.' } })
  vi.advanceTimersByTime(noticeLifetimeMs)
  expect(h.snapshots.at(-1)?.notice).toBeNull()
  h.controller.hover(true)
  expect(h.snapshots.at(-1)?.notice?.kind).toBe('setup')
  h.controller.hover(false)
  expect(h.snapshots.at(-1)?.notice).toBeNull()
  await h.settings.update({ models: { transcription: h.config, cleanup: null } })
  expect(h.snapshots.at(-1)?.configured).toBe(true)
  expect(h.controller.toggle()).toBe(true)
  expect(h.dictation.getState().sessions[0]?.state).toBe('recording')
})

test('a failed cleanup delivers the raw transcript, reports the cleanup error, and keeps the audio', async () => {
  const h = await harness({ cleanupError: 'Provider offline' })
  await h.record()
  expect(h.dictation.getState().sessions[0]).toMatchObject({ state: 'delivered', finalText: 'Raw transcript.', cleanupError: 'Provider offline' })
  expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'Cleanup failed: Provider offline. The raw transcript was pasted.' })
  expect(h.deleteAudio).not.toHaveBeenCalled()
  expect(await readFile(h.path, 'utf8')).toBe('audio')
})

test('a failed transcription shows an error notice and keeps the audio', async () => {
  const h = await harness({ transcriptionError: 'Invalid transcription key' })
  await h.record()
  expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'Invalid transcription key' })
  expect(h.deleteAudio).not.toHaveBeenCalled()
  expect(await readFile(h.path, 'utf8')).toBe('audio')
})

test('a failed delivery shows an error notice and keeps the audio', async () => {
  const h = await harness({ deliveryError: 'Clipboard unavailable' })
  await h.record()
  expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'Clipboard unavailable' })
  expect(h.deleteAudio).not.toHaveBeenCalled()
  expect(await readFile(h.path, 'utf8')).toBe('audio')
})

test('a delivered session with no error deletes its audio', async () => {
  const h = await harness()
  await h.record()
  await vi.waitFor(async () => { await expect(readFile(h.path)).rejects.toMatchObject({ code: 'ENOENT' }) })
  expect(h.deleteAudio).toHaveBeenCalledExactlyOnceWith(h.path)
  h.controller.loaded()
  expect(h.deleteAudio).toHaveBeenCalledTimes(1)
  await expect(removeAudio(h.path)).resolves.toBeUndefined()
  expect(h.snapshots.at(-1)?.notice).toBeNull()
})

test('capture errors use the error popup and dismiss on timeout or the next toggle', async () => {
  const h = await harness()
  vi.useFakeTimers()
  h.controller.toggle()
  const session = h.dictation.getState().sessions[0]
  if (!session) throw new Error('Missing recording')
  h.controller.captureFailed({ id: session.id, error: 'Microphone blocked' })
  expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'Microphone blocked' })
  vi.advanceTimersByTime(noticeLifetimeMs)
  expect(h.snapshots.at(-1)?.notice).toBeNull()
  h.controller.toggle()
  const next = h.dictation.getState().sessions.at(-1)
  if (!next) throw new Error('Missing recording')
  h.controller.captureFailed({ id: next.id, error: 'Could not save audio' })
  h.controller.toggle()
  expect(h.snapshots.at(-1)?.notice).toBeNull()
})
