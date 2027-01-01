import { EventEmitter } from 'node:events'
import { chmodSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { UpdateState } from '@shared/update'
import { createDictation } from '@main/dictation/dictation'
import { shutDown } from '@main/app/shutdown'

const electron = vi.hoisted(() => ({
  app: {
    isPackaged: true,
    getPath: vi.fn(),
    getVersion: () => '0.0.1',
    once: vi.fn(),
    prependOnceListener: vi.fn(),
    quit: vi.fn(),
  },
  native: { on: vi.fn(), checkForUpdates: vi.fn() },
  updater: {
    on: vi.fn(),
    checkForUpdates: vi.fn(),
    downloadUpdate: vi.fn(),
    setFeedURL: vi.fn(),
    quitAndInstall: vi.fn(),
    autoDownload: true,
    autoInstallOnAppQuit: true,
    disableDifferentialDownload: false,
  },
}))

vi.mock('electron', () => ({ app: electron.app, autoUpdater: electron.native }))

vi.mock('electron-updater', () => ({ autoUpdater: electron.updater }))

import { CancellationError, CancellationToken } from 'builder-util-runtime'
import { updateTimeouts } from './constants'
import { createUpdater, updateSupport } from './updater'

let events: EventEmitter
let native: EventEmitter
let lifecycle: EventEmitter
let directory: string

beforeEach(() => {
  vi.clearAllMocks()
  directory = mkdtempSync(join(tmpdir(), 'openyap-update-'))
  electron.app.isPackaged = true
  electron.app.getPath.mockReturnValue(join(directory, 'Contents/MacOS/OpenYap'))
  events = new EventEmitter()
  native = new EventEmitter()
  lifecycle = new EventEmitter()

  electron.app.once.mockImplementation((...args: Parameters<typeof lifecycle.once>) =>
    lifecycle.once(...args),
  )

  electron.app.prependOnceListener.mockImplementation(
    (...args: Parameters<typeof lifecycle.prependOnceListener>) =>
      lifecycle.prependOnceListener(...args),
  )

  electron.updater.on.mockImplementation((...args: Parameters<typeof events.on>) =>
    events.on(...args),
  )

  electron.native.on.mockImplementation((...args: Parameters<typeof native.on>) =>
    native.on(...args),
  )

  electron.updater.quitAndInstall.mockReset()
  electron.updater.checkForUpdates.mockResolvedValue(null)
  electron.updater.downloadUpdate.mockResolvedValue([])
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  rmSync(directory, { recursive: true, force: true })
})

function harness(delivery: Promise<void> = Promise.resolve()) {
  const transcribed = Promise.withResolvers<string>()
  const cleaned = Promise.withResolvers<string>()

  const dictation = createDictation({
    transcribe: () => transcribed.promise,
    clean: () => cleaned.promise,
    deliver: async () => {
      await delivery

      return {
        bundleId: 'test.app',
        appName: 'Test',
        windowTitle: null,
        project: null,
      }
    },
  })

  const states: UpdateState[] = []
  const updater = createUpdater({ dictation, publish: (state) => states.push(state) })

  return { updater, dictation, states, transcribed, cleaned }
}

test('dashboard checks are throttled for ten minutes and manual checks bypass the throttle without overlapping', () => {
  vi.useFakeTimers()
  vi.setSystemTime(0)

  const { updater } = harness()

  updater.dashboardOpened()
  updater.checkForUpdate()
  expect(electron.updater.checkForUpdates).toHaveBeenCalledTimes(1)
  events.emit('update-not-available')
  updater.dashboardOpened()
  vi.setSystemTime(599999)
  updater.dashboardOpened()
  expect(electron.updater.checkForUpdates).toHaveBeenCalledTimes(1)
  vi.setSystemTime(600000)
  updater.dashboardOpened()
  expect(electron.updater.checkForUpdates).toHaveBeenCalledTimes(2)
  events.emit('update-not-available')
  updater.checkForUpdate()
  expect(electron.updater.checkForUpdates).toHaveBeenCalledTimes(3)
})

test('development, a missing bundle and translocation cannot check or install', () => {
  electron.app.isPackaged = false
  expect(updateSupport()).toEqual({ kind: 'unsupported', reason: 'development' })

  const cannotUpdate = () => {
    const { updater } = harness()

    updater.checkForUpdate()
    updater.installUpdate()
    expect(electron.updater.checkForUpdates).not.toHaveBeenCalled()
    expect(electron.updater.downloadUpdate).not.toHaveBeenCalled()
    expect(electron.updater.quitAndInstall).not.toHaveBeenCalled()
    expect(electron.app.quit).not.toHaveBeenCalled()
  }

  cannotUpdate()
  electron.app.isPackaged = true
  chmodSync(directory, 0o500)
  expect(updateSupport()).toEqual({ kind: 'unsupported', reason: 'read-only-location' })
  cannotUpdate()
  chmodSync(directory, 0o700)
  electron.app.getPath.mockReturnValue('/missing/OpenYap.app/Contents/MacOS/OpenYap')
  expect(updateSupport()).toEqual({ kind: 'unsupported', reason: 'read-only-location' })

  cannotUpdate()

  electron.app.getPath.mockReturnValue(
    '/private/var/AppTranslocation/x/d/OpenYap.app/Contents/MacOS/OpenYap',
  )

  expect(updateSupport()).toEqual({ kind: 'unsupported', reason: 'read-only-location' })
  cannotUpdate()
})

test('feed override and updater options disable automatic and differential downloads', () => {
  vi.stubEnv('OPENYAP_UPDATE_FEED', 'http://127.0.0.1:8765')

  const { updater } = harness()

  updater.checkForUpdate()

  expect(electron.updater.setFeedURL).toHaveBeenCalledWith({
    provider: 'generic',
    url: 'http://127.0.0.1:8765',
  })

  expect(electron.updater).toMatchObject({
    autoDownload: false,
    autoInstallOnAppQuit: false,
    disableDifferentialDownload: true,
  })
})

test.each([
  'https://updates.example.com/releases',
  'http://127.0.0.1:8765',
  'http://[::1]:8765',
  'http://localhost:8765',
])('accepts a secure or loopback feed override: %s', (url) => {
  vi.stubEnv('OPENYAP_UPDATE_FEED', url)

  const { updater } = harness()

  updater.checkForUpdate()
  expect(electron.updater.setFeedURL).toHaveBeenCalledWith({ provider: 'generic', url })
  expect(electron.updater.checkForUpdates).toHaveBeenCalledTimes(1)
})

test.each([
  'http://updates.example.com/releases',
  'http://192.168.1.10:8765',
  'http://localhost.example.com:8765',
  'http://127.0.0.1.example.com:8765',
  'http://[2001:db8::1]:8765',
  'ftp://localhost:8765',
  'not a URL',
])('fails without checking any feed when the override is invalid or insecure: %s', (url) => {
  vi.stubEnv('OPENYAP_UPDATE_FEED', url)
  vi.spyOn(console, 'error').mockImplementation(() => {})

  const { updater } = harness()

  updater.checkForUpdate()
  expect(electron.updater.setFeedURL).not.toHaveBeenCalled()
  expect(electron.updater.checkForUpdates).not.toHaveBeenCalled()

  expect(updater.getState()).toEqual({
    kind: 'error',
    message: 'OPENYAP_UPDATE_FEED must be https, or http on localhost.',
    retry: 'check',
  })
})

test('a plain quit while an install waits for dictation quits without relaunching', async () => {
  const delivery = Promise.withResolvers<void>()
  const flushed = Promise.withResolvers<void>()
  const closeDatabase = vi.fn()
  const flushSettings = vi.fn(() => flushed.promise)
  let shutdown = Promise.resolve()

  lifecycle.once('before-quit', () => {
    shutdown = shutDown({
      drain: [dictation.close],
      steps: [closeDatabase, flushSettings, updater.finishQuit],
      timeout: 3_000,
    })
  })

  const { updater, dictation, transcribed, cleaned } = harness(delivery.promise)

  updater.checkForUpdate()
  events.emit('update-available', { version: '0.0.2' })
  updater.installUpdate()
  await Promise.resolve()
  dictation.start()
  native.emit('update-downloaded')
  expect(updater.getState()).toMatchObject({ kind: 'waiting', stage: 'install' })
  dictation.stop('audio.wav')
  transcribed.resolve('raw')
  cleaned.resolve('Final.')

  await vi.waitFor(() => expect(dictation.getState().sessions[0]?.state).toBe('delivering'))

  lifecycle.emit('before-quit')
  expect(closeDatabase).not.toHaveBeenCalled()
  delivery.resolve()
  await vi.waitFor(() => expect(flushSettings).toHaveBeenCalledTimes(1))
  expect(updater.getState()).toMatchObject({ kind: 'installing' })
  expect(closeDatabase).toHaveBeenCalledTimes(1)
  expect(electron.app.quit).not.toHaveBeenCalled()
  flushed.resolve()
  await shutdown
  expect(electron.app.quit).toHaveBeenCalledTimes(1)
  expect(electron.updater.quitAndInstall).not.toHaveBeenCalled()
})

test('Squirrel validation during a plain quit quits without relaunching', async () => {
  const flushed = Promise.withResolvers<void>()
  const closeDatabase = vi.fn()
  const flushSettings = vi.fn(() => flushed.promise)
  let shutdown = Promise.resolve()

  lifecycle.once('before-quit', () => {
    native.emit('update-downloaded')

    shutdown = shutDown({
      drain: [],
      steps: [closeDatabase, flushSettings, updater.finishQuit],
      timeout: 3_000,
    })
  })

  const { updater } = harness()

  updater.checkForUpdate()
  events.emit('update-available', { version: '0.0.2' })
  updater.installUpdate()
  await Promise.resolve()
  lifecycle.emit('before-quit')
  expect(updater.getState()).toMatchObject({ kind: 'installing' })
  await vi.waitFor(() => expect(flushSettings).toHaveBeenCalledTimes(1))
  expect(closeDatabase).toHaveBeenCalledTimes(1)
  expect(electron.app.quit).not.toHaveBeenCalled()
  flushed.resolve()
  await shutdown
  expect(electron.app.quit).toHaveBeenCalledTimes(1)
  expect(electron.updater.quitAndInstall).not.toHaveBeenCalled()
})

test('install waits through recording, transcription, cleanup, and delivery, then validates before shutdown', async () => {
  const { updater, dictation, transcribed, cleaned } = harness()

  updater.checkForUpdate()
  events.emit('update-available', { version: '0.0.2', releaseNotes: '### Features\n* Update' })
  dictation.start()
  updater.installUpdate()
  expect(updater.getState()).toMatchObject({ kind: 'waiting', stage: 'download' })
  dictation.stop('audio.wav')
  expect(electron.updater.downloadUpdate).not.toHaveBeenCalled()
  transcribed.resolve('raw')
  await Promise.resolve()
  expect(electron.updater.downloadUpdate).not.toHaveBeenCalled()
  cleaned.resolve('Final.')
  await vi.waitFor(() => expect(electron.updater.downloadUpdate).toHaveBeenCalledTimes(1))
  expect(electron.native.checkForUpdates).toHaveBeenCalledTimes(1)
  events.emit('update-downloaded')
  expect(electron.app.quit).not.toHaveBeenCalled()
  native.emit('update-downloaded')
  expect(updater.getState()).toMatchObject({ kind: 'installing' })
  expect(electron.app.quit).toHaveBeenCalledTimes(1)
  expect(electron.updater.quitAndInstall).not.toHaveBeenCalled()
  lifecycle.emit('before-quit')
  updater.finishQuit()
  expect(electron.updater.quitAndInstall).toHaveBeenCalledTimes(1)
})

test.each([
  [
    'throws',
    () =>
      electron.updater.quitAndInstall.mockImplementation(() => {
        throw new Error('ShipIt could not start')
      }),
  ],
  [
    'reports an error',
    () =>
      electron.updater.quitAndInstall.mockImplementation(() => {
        events.emit('error', new Error('ShipIt could not start'))
      }),
  ],
])('the app still quits when Squirrel %s during install', async (_, fail) => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  fail()

  const { updater } = harness()

  updater.checkForUpdate()
  events.emit('update-available', { version: '0.0.2' })
  updater.installUpdate()
  await Promise.resolve()
  native.emit('update-downloaded')
  expect(electron.app.quit).toHaveBeenCalledTimes(1)
  lifecycle.emit('before-quit')
  updater.finishQuit()
  expect(electron.updater.quitAndInstall).toHaveBeenCalledTimes(1)
  expect(electron.app.quit).toHaveBeenCalledTimes(2)
})

test('a recording started during download waits after validation and does not download twice', async () => {
  const { updater, dictation } = harness()

  updater.checkForUpdate()
  events.emit('update-available', { version: '0.0.2' })
  updater.installUpdate()
  await Promise.resolve()
  dictation.start()
  native.emit('update-downloaded')
  expect(updater.getState()).toMatchObject({ kind: 'waiting', stage: 'install' })
  expect(electron.app.quit).not.toHaveBeenCalled()
  dictation.cancel()
  expect(electron.app.quit).toHaveBeenCalledTimes(1)
  expect(electron.updater.downloadUpdate).toHaveBeenCalledTimes(1)
})

test('an install waits until the audio of a cancelled recording is kept', async () => {
  const { updater, dictation } = harness()

  updater.checkForUpdate()
  events.emit('update-available', { version: '0.0.2' })
  updater.installUpdate()
  await Promise.resolve()

  const started = dictation.start()

  if (!started.ok) throw new Error('Recording not started')

  native.emit('update-downloaded')
  dictation.cancel(true)
  expect(updater.getState()).toMatchObject({ kind: 'waiting', stage: 'install' })
  expect(electron.app.quit).not.toHaveBeenCalled()
  dictation.keepAudio(started.id, 'cancelled.wav')
  expect(electron.app.quit).toHaveBeenCalledTimes(1)
})

test('a Squirrel signature rejection keeps the app running and permits a download retry', async () => {
  const { updater } = harness()

  updater.checkForUpdate()
  events.emit('update-available', { version: '0.0.3' })
  updater.installUpdate()
  await Promise.resolve()
  events.emit('error', new Error('Code signature did not pass validation'))

  expect(updater.getState()).toMatchObject({
    kind: 'error',
    retry: 'download',
    release: { version: '0.0.3' },
  })

  expect(electron.app.quit).not.toHaveBeenCalled()
  updater.installUpdate()
  await vi.waitFor(() => expect(electron.updater.downloadUpdate).toHaveBeenCalledTimes(2))
})

test('check and download promise failures become retryable states', async () => {
  electron.updater.checkForUpdates.mockRejectedValueOnce(new Error('Offline'))

  const { updater } = harness()

  updater.checkForUpdate()

  await vi.waitFor(() =>
    expect(updater.getState()).toEqual({ kind: 'error', message: 'Offline', retry: 'check' }),
  )

  updater.checkForUpdate()
  events.emit('update-available', { version: '0.0.2' })
  electron.updater.downloadUpdate.mockRejectedValueOnce(new Error('Connection lost'))
  updater.installUpdate()

  await vi.waitFor(() =>
    expect(updater.getState()).toMatchObject({
      kind: 'error',
      message: 'Connection lost',
      retry: 'download',
    }),
  )

  expect(electron.app.quit).not.toHaveBeenCalled()
})

test('a feed with no published release counts as up to date', async () => {
  electron.updater.checkForUpdates.mockRejectedValueOnce(
    Object.assign(new Error('Cannot find channel "latest-mac.yml" update info: HttpError: 404'), {
      code: 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND',
    }),
  )

  const { updater } = harness()

  updater.checkForUpdate()

  await vi.waitFor(() => expect(updater.getState()).toMatchObject({ kind: 'idle' }))
})

test('a check that never answers ends in an error, and a retry takes the answer that comes late', () => {
  vi.useFakeTimers()
  electron.updater.checkForUpdates.mockReturnValue(new Promise(() => {}))

  const { updater } = harness()

  updater.checkForUpdate()
  vi.advanceTimersByTime(updateTimeouts.stalledMs - 1)
  expect(updater.getState()).toEqual({ kind: 'checking' })
  vi.advanceTimersByTime(1)
  expect(updater.getState()).toMatchObject({ kind: 'error', retry: 'check' })
  updater.checkForUpdate()
  expect(updater.getState()).toEqual({ kind: 'checking' })
  events.emit('update-available', { version: '0.0.3' })
  expect(updater.getState()).toMatchObject({ kind: 'available', release: { version: '0.0.3' } })
})

test('a download that stops making progress is cancelled and can be retried, a slow one is not', async () => {
  vi.useFakeTimers()

  // Like electron-updater, a cancelled download rejects only after it deletes its temporary file.
  electron.updater.downloadUpdate.mockImplementation(
    (token: CancellationToken) =>
      new Promise((_, reject) =>
        token.once('cancel', () => setTimeout(() => reject(new CancellationError()), 10)),
      ),
  )

  const { updater } = harness()

  updater.checkForUpdate()
  events.emit('update-available', { version: '0.0.3' })
  updater.installUpdate()
  await vi.advanceTimersByTimeAsync(0)

  for (let received = 1; received <= 3; received++) {
    vi.advanceTimersByTime(updateTimeouts.stalledMs - 1)
    events.emit('download-progress', { transferred: received, total: 10 })
  }

  expect(updater.getState()).toMatchObject({ kind: 'downloading', received: 3 })
  vi.advanceTimersByTime(updateTimeouts.stalledMs)
  expect(electron.updater.downloadUpdate.mock.calls[0]?.[0]).toMatchObject({ cancelled: true })

  expect(updater.getState()).toMatchObject({
    kind: 'error',
    retry: 'download',
    release: { version: '0.0.3' },
  })

  updater.installUpdate()
  await vi.advanceTimersByTimeAsync(0)
  expect(electron.updater.downloadUpdate).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(10)
  expect(electron.updater.downloadUpdate).toHaveBeenCalledTimes(2)
  expect(electron.updater.downloadUpdate.mock.calls[1]?.[0]).toMatchObject({ cancelled: false })
  expect(updater.getState()).toMatchObject({ kind: 'downloading', received: 0 })
})

test('a stalled download that still finishes does not start Squirrel', async () => {
  vi.useFakeTimers()

  const finished = Promise.withResolvers<string[]>()

  electron.updater.downloadUpdate.mockReturnValue(finished.promise)

  const { updater } = harness()

  updater.checkForUpdate()
  events.emit('update-available', { version: '0.0.3' })
  updater.installUpdate()
  vi.advanceTimersByTime(updateTimeouts.stalledMs)
  finished.resolve([])
  await vi.advanceTimersByTimeAsync(0)
  expect(electron.native.checkForUpdates).not.toHaveBeenCalled()
  expect(updater.getState()).toMatchObject({ kind: 'error', retry: 'download' })
})

test('Squirrel validation after the download is never timed out', async () => {
  vi.useFakeTimers()

  const { updater } = harness()

  updater.checkForUpdate()
  events.emit('update-available', { version: '0.0.3' })
  updater.installUpdate()
  await vi.advanceTimersByTimeAsync(0)
  expect(electron.native.checkForUpdates).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(updateTimeouts.stalledMs * 2)
  expect(updater.getState()).toMatchObject({ kind: 'downloading', release: { version: '0.0.3' } })
  native.emit('update-downloaded')
  expect(updater.getState()).toMatchObject({ kind: 'installing' })
})
