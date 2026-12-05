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

const updateFeedSchema = z.url({ protocol: /^https?$/ }).refine((value) => {
  const url = URL.parse(value)

  return (
    url !== null &&
    (url.protocol === 'https:' || ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname))
  )
})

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
  let quitting = false
  let installOnQuit = false
  let installAttempted = false

  // Capture registers first and can drain dictation in its quit handler.
  // Only a quit started by the install relaunches. Squirrel still applies a
  // validated update when OpenYap quits for any other reason.
  app.prependOnceListener('before-quit', () => {
    quitting = true
    installOnQuit = state.kind === 'installing'
  })

  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  // The newest release has no blockmap for the installed version, so a differential download always errors and falls back.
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
          const feed = updateFeedSchema.safeParse(process.env.OPENYAP_UPDATE_FEED)

          // A test build must never fall back to the real release feed.
          if (!feed.success) {
            failed(new Error('OPENYAP_UPDATE_FEED must be https, or http on localhost.'))

            return
          }

          autoUpdater.setFeedURL({ provider: 'generic', url: feed.data })
        }

        // The generic feed reads releases/latest/download, so update checks never call the GitHub API.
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
    } else if (state.kind === 'installing' && !quitting) app.quit()
  }

  function failed(error: unknown): void {
    // Storage is already closed, so a failed install must still end the process.
    if (installAttempted) {
      console.error('Update install failed', error)
      app.quit()

      return
    }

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
      if (!installOnQuit) {
        app.quit()

        return
      }

      installAttempted = true

      try {
        autoUpdater.quitAndInstall()
      } catch (error) {
        failed(error)
      }
    },
  }
}
