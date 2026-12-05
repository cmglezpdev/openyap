import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, clipboard, ClipboardItem } from 'electron'
import type { BrowserWindow } from 'electron'
import { recordHistory } from '@main/storage/history'
import type { Usage } from '@main/storage/usage'
import type { History } from '@main/storage/history'
import { createHistoryActions } from '@main/history/actions'
import type { Platform } from '@main/platform/platform'
import { createDeliverer } from '@main/platform/deliverer'
import { pasteLast } from './paste-last'
import { createPipeline } from '@main/models/pipeline'
import { providers } from '@main/providers'
import type { SecretStore } from '@main/secrets/store'
import { createDictation } from '@main/dictation/dictation'
import { createMediaControl } from './media-control'
import { createCaptureController } from './controller'
import { recordingPath } from '@main/history/audio-files'
import { registerPillIpc, sendPill } from '@main/ipc/pill-ipc'
import { shutDown } from '@main/app/shutdown'
import type { SettingsStore } from '@main/storage/settings'
import { presentationOf, pillWindowSize } from '@shared/pill'
import type { PillNotice } from '@shared/pill'
import type { Session } from '@shared/session'
import { movePill, resizePill, savedPillPosition, setPillHidden } from '@main/windows/pill'

export function connectCapture(
  pill: BrowserWindow,
  userData: string,
  settings: SettingsStore,
  secrets: SecretStore,
  openSpeech: () => void,
  platform: Platform,
  history: History,
  usage: Usage,
  closeDatabase: () => void,
  finishQuit: () => void = () => app.quit(),
) {
  const pipeline = createPipeline({
    settings,
    secrets,
    readFile,
    providers,
    recordUsage: usage.record,
  })

  const deliver = createDeliverer({
    platform,
    clipboard: {
      ...clipboard,
      async read() {
        return Promise.all(
          (await clipboard.read()).map(
            async (item) =>
              new ClipboardItem(
                Object.fromEntries(
                  await Promise.all(
                    item.types.map(async (type) => [type, await item.getType(type)]),
                  ),
                ),
              ),
          ),
        )
      },
    },
  })

  const dictation = createDictation({ ...pipeline, deliver })

  const offHistory = recordHistory(dictation, history)
  const recordings = join(userData, 'recordings')

  const actions = createHistoryActions({
    history,
    pipeline,
    settings,
    recordingPath: (id) => recordingPath(recordings, id),
  })

  const media = createMediaControl({ dictation, settings, platform })

  // The window is sized from what the pill shows and whether the pointer is over it, because a
  // hovered error notice shows its full text.
  let shown: { sessions: readonly Session[]; notice: PillNotice | null; hidden: boolean } = {
    sessions: dictation.getState().sessions,
    notice: null,
    hidden: false,
  }

  let hovered = false
  let pillHidden: boolean | undefined

  const fitPill = (): void => {
    resizePill(pill, pillWindowSize(presentationOf(shown.sessions), shown.notice, hovered))
  }

  const controller = createCaptureController({
    dictation,
    settings,
    pasteLast: () => pasteLast({ history, deliver }),
    sendCommand: (command) => {
      sendPill(pill, 'captureCommand', command)
    },
    publish({ sessions, notice, configured, recordingSound, hidden }) {
      for (const session of sessions) {
        const name = `openyap:ready:${session.id}`

        if (session.state === 'ready' && performance.getEntriesByName(name).length === 0)
          performance.mark(name)

        const recording = `openyap:recording:${session.id}`

        if (session.state === 'recording' && performance.getEntriesByName(recording).length === 0)
          performance.mark(recording)
      }

      if (hidden !== pillHidden) {
        pillHidden = hidden
        setPillHidden(pill, hidden)
      }
      if (hidden) hovered = false

      shown = { sessions, notice, hidden }
      fitPill()
      sendPill(pill, 'hidden', hidden)
      sendPill(pill, 'sessions', sessions)
      sendPill(pill, 'notice', notice)
      sendPill(pill, 'configured', configured)
      sendPill(pill, 'recordingSound', recordingSound)
    },
    saveAudio: async ({ id, audio }) => {
      await mkdir(recordings, { recursive: true })

      const path = recordingPath(recordings, id)

      await writeFile(path, audio, { mode: 0o600 })

      return path
    },
  })

  let drag: { x: number; y: number } | null = null
  let appliedPosition = settings.get().pillPosition

  // Only a preset moves the pill. A point comes from a drag, which has already put the pill there.
  const offPosition = settings.subscribe(({ pillPosition }) => {
    const changed = pillPosition !== appliedPosition

    appliedPosition = pillPosition
    if (changed && typeof pillPosition === 'string' && !drag) movePill(pill, pillPosition)
  })

  registerPillIpc(pill, {
    toggle() {
      if (!controller.toggle()) openSpeech()
    },
    hover(value) {
      hovered = value && !shown.hidden
      controller.hover(hovered)
      fitPill()
    },
    cancel: controller.cancel,
    captureFinished: controller.captureFinished,
    captureFailed: controller.captureFailed,
    loaded: controller.loaded,
    dragStart() {
      drag = savedPillPosition(pill)
    },
    dragMove({ dx, dy }) {
      if (!drag) return

      movePill(pill, { x: drag.x + dx, y: drag.y + dy })
    },
    dragEnd() {
      if (!drag) return

      drag = null

      const { x, y } = savedPillPosition(pill)

      void settings.update({ pillPosition: { x, y } }).catch((error) => {
        console.error('Saving pill position failed', error)
      })
    },
  })

  pill.webContents.on('render-process-gone', () => {
    const recording = dictation.getState().sessions.find((session) => session.state === 'recording')

    if (recording) controller.captureFailed({ id: recording.id, error: 'Capture process closed' })
  })

  app.once('before-quit', (event) => {
    event.preventDefault()

    // Electron records the cancelled quit when this event returns. A quit that finishQuit starts
    // before then is forgotten, and the app stays open without windows. So shut down in a later task.
    setImmediate(() => {
      void shutDown({
        drain: [media.dispose, dictation.close, controller.closePasteLast],
        steps: [offHistory, closeDatabase, settings.flush, finishQuit],
        timeout: 3_000,
      })
    })
  })

  const offHotkey = platform.onHotkey(controller.hotkey)

  pill.once('closed', () => {
    offPosition()
    offHotkey()
    void media.dispose()
    controller.dispose()
  })

  return {
    dictation,
    actions,
    toggle() {
      if (!controller.toggle()) openSpeech()
    },
  }
}
