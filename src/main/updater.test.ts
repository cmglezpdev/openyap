import { EventEmitter } from 'node:events'
import { chmodSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { UpdateState } from '@shared/update'
import { createDictation } from './dictation/dictation'

const electron = vi.hoisted(() => ({
  app: { isPackaged: true, getPath: vi.fn(), once: vi.fn(), quit: vi.fn() },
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

import { createUpdater, updateSupport } from './updater'

let events: EventEmitter
let native: EventEmitter
let directory: string

beforeEach(() => {
  vi.clearAllMocks()
  directory = mkdtempSync(join(tmpdir(), 'openyap-update-'))
  electron.app.isPackaged = true
  electron.app.getPath.mockReturnValue(join(directory, 'Contents/MacOS/OpenYap'))
  events = new EventEmitter()
  native = new EventEmitter()

  electron.updater.on.mockImplementation((...args: Parameters<typeof events.on>) =>
    events.on(...args),
  )

  electron.native.on.mockImplementation((...args: Parameters<typeof native.on>) =>
    native.on(...args),
  )

  electron.updater.checkForUpdates.mockResolvedValue(null)
  electron.updater.downloadUpdate.mockResolvedValue([])
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  rmSync(directory, { recursive: true, force: true })
})

function harness() {
  const transcribed = Promise.withResolvers<string>()
  const cleaned = Promise.withResolvers<string>()

  const dictation = createDictation({
    transcribe: () => transcribed.promise,
    clean: () => cleaned.promise,
    deliver: async () => ({
      bundleId: 'test.app',
      appName: 'Test',
      windowTitle: null,
      project: null,
    }),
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

  const { updater } = harness()

  updater.checkForUpdate()
  updater.installUpdate()
  expect(electron.updater.checkForUpdates).not.toHaveBeenCalled()
  electron.app.isPackaged = true
  chmodSync(directory, 0o500)
  expect(updateSupport()).toEqual({ kind: 'unsupported', reason: 'read-only-location' })
  chmodSync(directory, 0o700)
  electron.app.getPath.mockReturnValue('/missing/OpenYap.app/Contents/MacOS/OpenYap')
  expect(updateSupport()).toEqual({ kind: 'unsupported', reason: 'read-only-location' })

  electron.app.getPath.mockReturnValue(
    '/private/var/AppTranslocation/x/d/OpenYap.app/Contents/MacOS/OpenYap',
  )

  expect(updateSupport()).toEqual({ kind: 'unsupported', reason: 'read-only-location' })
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

test('invalid feed retries stay errors without checking the default remote feed', () => {
  vi.stubEnv('OPENYAP_UPDATE_FEED', 'not a URL')

  const { updater } = harness()

  updater.checkForUpdate()
  expect(updater.getState()).toMatchObject({ kind: 'error', retry: 'check' })
  updater.checkForUpdate()
  expect(updater.getState()).toMatchObject({ kind: 'error', retry: 'check' })
  expect(electron.updater.checkForUpdates).not.toHaveBeenCalled()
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
  updater.finishQuit()
  expect(electron.updater.quitAndInstall).toHaveBeenCalledTimes(1)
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
  expect(electron.updater.downloadUpdate).toHaveBeenCalledTimes(2)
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
