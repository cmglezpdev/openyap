import { accessSync, constants } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { app, autoUpdater as nativeUpdater } from 'electron'
import { autoUpdater } from 'electron-updater'
import { z } from 'zod'
import type { UpdateState } from '@shared/update'
import type { Dictation } from './dictation/dictation'
import {
  noPublishedRelease,
  parseReleaseNotes,
  updateErrorMessage,
  updateTransition,
} from './update-reducer'
import type { UpdateEvent } from './update-reducer'

export type Updater = {
  getState(): UpdateState
  checkForUpdate(): void
  installUpdate(): void
  dashboardOpened(): void
  finishQuit(): void
}

export function updateSupport(): UpdateState {
  if (!app.isPackaged) return { kind: 'unsupported', reason: 'development' }

  const bundle = resolve(app.getPath('exe'), '../../..')

  try {
    if (bundle.includes('/AppTranslocation/')) throw new Error('Translocated bundle')

    accessSync(bundle, constants.W_OK)
    accessSync(dirname(bundle), constants.W_OK)
  } catch {
    return { kind: 'unsupported', reason: 'read-only-location' }
  }

  return { kind: 'idle', checkedAt: null }
}

export function createUpdater({
  dictation,
  publish,
}: {
  dictation: Pick<Dictation, 'getState' | 'subscribe'>
  publish(state: UpdateState): void
}): Updater {
  let state = updateSupport()
  let lastCheck: number | null = null

  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.disableDifferentialDownload = true

  const busy = (): boolean =>
    dictation
      .getState()
      .sessions.some(
        ({ state }) =>
          state === 'recording' ||
          state === 'transcribing' ||
          state === 'cleaning' ||
          state === 'ready' ||
          state === 'delivering',
      )

  function dispatch(event: UpdateEvent): void {
    const next = updateTransition(state, event)

    if (next === state) return

    const previous = state

    state = next
    publish(state)

    if (state.kind === 'checking') {
      lastCheck = Date.now()

      try {
        if (process.env.OPENYAP_UPDATE_FEED) {
          const url = z.url({ protocol: /^https?$/ }).parse(process.env.OPENYAP_UPDATE_FEED)

          autoUpdater.setFeedURL({ provider: 'generic', url })
        }

        void autoUpdater.checkForUpdates().catch(failed)
      } catch (error) {
        failed(error)
      }
    } else if (state.kind === 'downloading' && previous.kind !== 'downloading') {
      // With autoInstallOnAppQuit=false, electron-updater only downloads the zip.
      // Ask Squirrel to validate it before shutting down storage or dictation.
      void autoUpdater
        .downloadUpdate()
        .then(() => nativeUpdater.checkForUpdates())
        .catch(failed)
    } else if (state.kind === 'installing') app.quit()
  }

  function failed(error: unknown): void {
    if (state.kind === 'checking' && noPublishedRelease(error)) {
      dispatch({ type: 'notAvailable', checkedAt: Date.now() })

      return
    }

    if (state.kind === 'checking' || state.kind === 'downloading')
      console.error('Update failed', error)

    dispatch({ type: 'failed', message: updateErrorMessage(error) })
  }

  autoUpdater.on('update-available', (info) => {
    dispatch({
      type: 'available',
      release: {
        version: info.version,
        notes: parseReleaseNotes(typeof info.releaseNotes === 'string' ? info.releaseNotes : ''),
      },
    })
  })

  autoUpdater.on('update-not-available', () =>
    dispatch({ type: 'notAvailable', checkedAt: Date.now() }),
  )

  autoUpdater.on('download-progress', ({ transferred, total }) =>
    dispatch({ type: 'progress', received: transferred, total }),
  )

  autoUpdater.on('error', failed)
  nativeUpdater.on('update-downloaded', () => dispatch({ type: 'downloaded', busy: busy() }))

  const offDictation = dictation.subscribe(() => {
    if (!busy()) dispatch({ type: 'dictationIdle' })
  })

  app.once('will-quit', offDictation)

  return {
    getState: () => state,
    checkForUpdate: () => dispatch({ type: 'check' }),
    installUpdate: () => dispatch({ type: 'install', busy: busy() }),
    dashboardOpened() {
      if (lastCheck === null || Date.now() - lastCheck >= 10 * 60 * 1000)
        dispatch({ type: 'check' })
    },
    finishQuit() {
      if (state.kind === 'installing') autoUpdater.quitAndInstall()
      else app.quit()
    },
  }
}
