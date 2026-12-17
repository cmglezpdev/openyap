import { accessSync, constants } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { CancellationToken } from 'builder-util-runtime'
import { app, autoUpdater as nativeUpdater } from 'electron'
import { autoUpdater } from 'electron-updater'
import { changelogSchema } from '@shared/update'
import type { UpdateState } from '@shared/update'
import type { Dictation } from '@main/dictation/dictation'
import { env } from '@main/app/env'
import { updateTimeouts } from './constants'
import { updateErrors } from './errors'
import { noPublishedRelease, releasesSince, updateErrorMessage, updateTransition } from './reducer'
import type { UpdateEvent } from './reducer'
import { log } from '@main/app/log'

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
    if (bundle.includes('/AppTranslocation/')) throw updateErrors.translocated()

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
  let stallTimer: NodeJS.Timeout | undefined
  let download = new CancellationToken()
  let downloadSettled: Promise<void> = Promise.resolve()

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

    // Electron's request never reports a socket, so electron-updater's own timeout never starts.
    clearTimeout(stallTimer)

    if (state.kind === 'checking' || state.kind === 'downloading')
      stallTimer = setTimeout(stalled, updateTimeouts.stalledMs)

    if (state.kind === 'checking') {
      lastCheck = Date.now()

      try {
        // A bad override throws here, so a test build never falls back to the real release feed.
        const feed = env.OPENYAP_UPDATE_FEED

        if (feed) autoUpdater.setFeedURL({ provider: 'generic', url: feed })

        // The generic feed reads releases/latest/download, so update checks never call the GitHub API.
        void autoUpdater.checkForUpdates().catch(failed)
      } catch (error) {
        failed(error)
      }
    } else if (state.kind === 'downloading' && previous.kind !== 'downloading') {
      // With autoInstallOnAppQuit=false, electron-updater only downloads the zip.
      // Ask Squirrel to validate it before shutting down storage or dictation.
      const token = (download = new CancellationToken())

      // electron-updater hands a retry the cancelled download until that one settles.
      // A cancelled download already reported its stall, so its outcome is dropped.
      downloadSettled = downloadSettled
        .then(() => autoUpdater.downloadUpdate(token))
        .then(() => {
          if (token.cancelled) return

          // Squirrel reads the zip from electron-updater's local server and cannot be cancelled.
          // A retry while it runs would be refused, so its validation is never timed.
          clearTimeout(stallTimer)
          nativeUpdater.checkForUpdates()
        })
        .catch((error: unknown) => {
          if (!token.cancelled) failed(error)
        })
    } else if (state.kind === 'installing' && !quitting) app.quit()
  }

  function stalled(): void {
    // A stuck check cannot be cancelled. A retry joins it, so two checks never race to set the release.
    if (state.kind === 'downloading') download.cancel()

    failed(updateErrors.stalled())
  }

  function failed(error: unknown): void {
    // Storage is already closed, so a failed install must still end the process.
    if (installAttempted) {
      log.error('Update install failed', error)
      app.quit()

      return
    }

    if (state.kind === 'checking' && noPublishedRelease(error)) {
      dispatch({ type: 'notAvailable', checkedAt: Date.now() })

      return
    }

    if (state.kind === 'checking' || state.kind === 'downloading') log.error('Update failed', error)

    dispatch({ type: 'failed', message: updateErrorMessage(error) })
  }

  autoUpdater.on('update-available', (info) => {
    // info is the whole latest-mac.yml, so it carries the changelog line that the release workflow adds.
    const changelog = changelogSchema.safeParse('changelog' in info ? info.changelog : undefined)

    if (!changelog.success) console.error('Update changelog is missing or invalid', changelog.error)

    dispatch({
      type: 'available',
      release: {
        version: info.version,
        changelog: changelog.success ? releasesSince(changelog.data, app.getVersion()) : [],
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
