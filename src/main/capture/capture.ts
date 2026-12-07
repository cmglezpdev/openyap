import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, clipboard, ClipboardItem, screen } from 'electron'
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
import { presentationOf, pillWindowSize, notchContentHeight, notchLayouts } from '@shared/pill'
import type { PillNotice, Notch, PillPlacement } from '@shared/pill'
import type { Session } from '@shared/session'
import { notchBounds, notchWindowWidth } from '@main/windows/position'
import {
  movePill,
  resizePill,
  savedPillPosition,
  setPillHidden,
  setPillPlacement,
} from '@main/windows/pill'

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
  let shown: {
    sessions: readonly Session[]
    notice: PillNotice | null
    summary: boolean
    hidden: boolean
  } = {
    sessions: dictation.getState().sessions,
    notice: null,
    summary: false,
    hidden: false,
  }

  let hovered = false
  let pillHidden: boolean | undefined

  let notches: readonly Notch[] = []
  let measurement = 0

  const fitPill = (): void => {
    if (pill.isDestroyed()) return

    const current = settings.get()
    const display = screen.getPrimaryDisplay()
    const notch = notches.find((item) => item.displayId === display.id) ?? null

    const placement: PillPlacement =
      current.pillPosition === 'notch'
        ? {
            kind: 'notch',
            layout: current.notchLayout,
            camera: notch
              ? {
                  left: notchLayouts[current.notchLayout].wing,
                  width: notch.width,
                  height: notch.height,
                }
              : null,
          }
        : { kind: 'floating' }

    setPillPlacement(pill, placement, notch)

    resizePill(
      pill,
      placement.kind === 'notch'
        ? notchBounds({
            display: display.bounds,
            notch,
            width: notchWindowWidth(placement.layout, shown.summary, notch),
            contentHeight: notchContentHeight(placement, shown.notice, hovered),
          })
        : pillWindowSize(presentationOf(shown.sessions), shown.notice, hovered),
    )

    sendPill(pill, 'placement', placement)
  }

  const measureNotches = async (): Promise<void> => {
    if (settings.get().pillPosition !== 'notch') return

    const version = ++measurement
    const measured = await platform.notches().catch(() => null)

    if (version !== measurement || pill.isDestroyed() || settings.get().pillPosition !== 'notch')
      return

    if (measured) notches = measured

    fitPill()
  }

  const controller = createCaptureController({
    dictation,
    settings,
    forSession: usage.forSession,
    pasteLast: () => pasteLast({ history, deliver }),
    sendCommand: (command) => {
      sendPill(pill, 'captureCommand', command)
    },
    publish({ sessions, summary, notice, configured, recordingSound, hidden }) {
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
      // A notice that appears under a resting pointer draws collapsed, so the window is sized that way too.
      if (hidden || (notice && !shown.notice)) hovered = false

      // As in the pill, a summary shows only while no session records or processes.
      shown = {
        sessions,
        notice,
        summary: summary !== null && presentationOf(sessions).kind === 'idle',
        hidden,
      }

      fitPill()
      sendPill(pill, 'hidden', hidden)
      sendPill(pill, 'sessions', sessions)
      sendPill(pill, 'notice', notice)
      sendPill(pill, 'summary', summary)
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
  let appliedLayout = settings.get().notchLayout

  const offPosition = settings.subscribe(({ pillPosition, notchLayout }) => {
    // Each write hands over a fresh clone, so a saved custom spot is compared by value.
    const changed =
      typeof pillPosition === 'string' || typeof appliedPosition === 'string'
        ? pillPosition !== appliedPosition
        : pillPosition.x !== appliedPosition.x || pillPosition.y !== appliedPosition.y

    const layoutChanged = notchLayout !== appliedLayout

    appliedPosition = pillPosition
    appliedLayout = notchLayout

    if (pillPosition === 'notch') {
      drag = null
      if (changed) void measureNotches()
      if (changed || layoutChanged) fitPill()
    } else if (changed && !drag) {
      movePill(pill, pillPosition)
      fitPill()
    }
  })

  const displaysChanged = (): void => {
    if (settings.get().pillPosition !== 'notch') return

    fitPill()
    void measureNotches()
  }

  screen.on('display-added', displaysChanged)
  screen.on('display-removed', displaysChanged)
  screen.on('display-metrics-changed', displaysChanged)
  void measureNotches()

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
      if (settings.get().pillPosition === 'notch') return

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
    measurement++
    screen.removeListener('display-added', displaysChanged)
    screen.removeListener('display-removed', displaysChanged)
    screen.removeListener('display-metrics-changed', displaysChanged)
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
