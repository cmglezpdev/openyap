import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, clipboard, ClipboardItem } from 'electron'
import type { BrowserWindow } from 'electron'
import { createYieldFocus } from './yield-focus'
import { background } from './windows/background'
import { recordHistory } from './storage/history'
import type { History } from './storage/history'
import { createHistoryActions } from './history-actions'
import type { Platform } from './platform/platform'
import { createDeliverer } from './platform/deliverer'
import { createPipeline } from './pipeline'
import { providers } from './providers'
import type { SecretStore } from './secrets/store'
import { createDictation } from './dictation/dictation'
import { createMediaControl } from './media-control'
import { createCaptureController } from './capture-controller'
import { recordingPath, removeAudio } from './audio-files'
import { registerPillIpc, sendPill } from './ipc'
import { installPermissions } from './permissions'
import type { SettingsStore } from './storage/settings'
import { presentationOf, pillWindowSize } from '../shared/pill'
import { movePill, resizePill, savedPillPosition } from './windows/pill'

export function connectCapture(pill: BrowserWindow, userData: string, settings: SettingsStore, secrets: SecretStore, openSettings: () => void, platform: Platform, history: History, closeDatabase: () => void) {
  const pipeline = createPipeline({ settings, secrets, readFile, providers })
  const dictation = createDictation({
    ...pipeline,
    yieldFocus: createYieldFocus({
      background,
      active: () => app.isActive(),
      hide: () => { app.hide() },
      show: () => { app.show() },
      onResign(listener) {
        const resigned = (): void => { listener() }
        app.on('did-resign-active', resigned)
        return () => { app.off('did-resign-active', resigned) }
      },
    }),
    deliver: createDeliverer({ platform, clipboard: {
      ...clipboard,
      async read() {
        return Promise.all((await clipboard.read()).map(async item => new ClipboardItem(Object.fromEntries(
          await Promise.all(item.types.map(async type => [type, await item.getType(type)])),
        ))))
      },
    } }),
  })
  const offHistory = recordHistory(dictation, history)
  const recordings = join(userData, 'recordings')
  const actions = createHistoryActions({ history, dictation, pipeline, settings, recordingPath: id => recordingPath(recordings, id), removeAudio })
  const media = createMediaControl({ dictation, settings, platform })
  const controller = createCaptureController({
    dictation, settings, removeAudio,
    sendCommand: command => { sendPill(pill, 'captureCommand', command) },
    publish({ sessions, notice, configured, recordingSound }) {
      for (const session of sessions) {
        const name = `openyap:ready:${session.id}`
        if (session.state === 'ready' && performance.getEntriesByName(name).length === 0) performance.mark(name)
        const recording = `openyap:recording:${session.id}`
        if (session.state === 'recording' && performance.getEntriesByName(recording).length === 0) performance.mark(recording)
      }
      resizePill(pill, pillWindowSize(presentationOf(sessions), notice))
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
  installPermissions(pill)
  registerPillIpc(pill, {
    toggle() { if (!controller.toggle()) openSettings() },
    hover: controller.hover,
    cancel: controller.cancel,
    captureFinished: controller.captureFinished,
    captureFailed: controller.captureFailed,
    loaded: controller.loaded,
    dragStart() { drag = savedPillPosition(pill) },
    dragMove({ dx, dy }) {
      if (!drag) return
      movePill(pill, { x: drag.x + dx, y: drag.y + dy })
    },
    dragEnd() {
      if (!drag) return
      drag = null
      const { x, y } = savedPillPosition(pill)
      void settings.update({ pillPosition: { x, y } }).catch(error => { console.error('Saving pill position failed', error) })
    },
  })
  pill.webContents.on('render-process-gone', () => {
    const recording = dictation.getState().sessions.find(session => session.state === 'recording')
    if (recording) controller.captureFailed({ id: recording.id, error: 'Capture process closed' })
  })
  app.once('before-quit', event => {
    event.preventDefault()
    const timeout = Promise.withResolvers<void>()
    const timer = setTimeout(timeout.resolve, 3_000)
    void Promise.race([Promise.all([media.dispose(), dictation.close()]), timeout.promise])
      .finally(() => { clearTimeout(timer) })
      .then(() => { offHistory(); closeDatabase() })
      .then(() => settings.flush()).catch(() => {}).then(() => { app.quit() })
  })
  const offHotkey = platform.onHotkey(controller.hotkey)
  pill.once('closed', () => {
    offHotkey()
    void media.dispose()
    controller.dispose()
  })
  return { dictation, actions, toggle() { if (!controller.toggle()) openSettings() } }
}
