import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, clipboard, screen } from 'electron'
import type { BrowserWindow } from 'electron'
import { createPipeline } from './pipeline'
import { providers } from './providers'
import type { SecretStore } from './secrets/store'
import { createDictation } from './dictation/dictation'
import { createRecorder } from './dictation/recorder'
import { registerPillIpc, sendPill } from './ipc'
import { installPermissions } from './permissions'
import type { SettingsStore } from './storage/settings'
import { pillPosition } from './windows/position'
import { presentationOf, pillWindowSize } from '../shared/pill'
import { resizePill, savedPillPosition } from './windows/pill'

export function connectCapture(pill: BrowserWindow, userData: string, settings: SettingsStore, secrets: SecretStore): void {
  const dictation = createDictation({
    ...createPipeline({ settings, secrets, readFile, providers }),
    deliver: async ({ finalText }) => { await clipboard.writeText(finalText) },
  })
  let captureError: string | null = null
  const recorder = createRecorder({
    dictation,
    sendCommand: command => { sendPill(pill, 'captureCommand', command) },
    saveAudio: async ({ id, audio }) => {
      const directory = join(userData, 'recordings')
      await mkdir(directory, { recursive: true })
      const path = join(directory, `${id}.webm`)
      await writeFile(path, audio, { mode: 0o600 })
      return path
    },
    reportError(error) {
      captureError = error
      resizePill(pill, pillWindowSize(presentationOf([]), captureError))
      sendPill(pill, 'captureError', captureError)
    },
  })
  const unsubscribe = dictation.subscribe(state => {
    resizePill(pill, pillWindowSize(presentationOf(state.sessions), captureError))
    sendPill(pill, 'sessions', state.sessions)
  })
  let drag: { x: number; y: number } | null = null
  installPermissions(pill)
  registerPillIpc(pill, {
    toggle() {
      captureError = null
      sendPill(pill, 'captureError', null)
      recorder.toggle()
    },
    cancel: recorder.cancel,
    captureFinished: recorder.captureFinished,
    captureFailed: recorder.captureFailed,
    loaded() {
      sendPill(pill, 'sessions', dictation.getState().sessions)
      sendPill(pill, 'captureError', captureError)
    },
    dragStart() { drag = pill.getBounds() },
    dragMove({ dx, dy }) {
      if (!drag) return
      const position = pillPosition({ x: drag.x + dx, y: drag.y + dy }, screen.getAllDisplays().map(display => display.workArea), screen.getPrimaryDisplay().workArea, pill.getBounds())
      pill.setPosition(position.x, position.y, false)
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
    if (recording) recorder.captureFailed({ id: recording.id, error: 'Capture process closed' })
  })
  app.once('before-quit', event => {
    event.preventDefault()
    void settings.flush().catch(() => {}).then(() => { app.quit() })
  })
  pill.once('closed', unsubscribe)
}
