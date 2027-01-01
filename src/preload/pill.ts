import { contextBridge, ipcRenderer } from 'electron'
import { channel } from '@shared/ipc'
import type { Intent, OpenYap, Payload, PillEvents } from '@shared/ipc'

function send<K extends Intent>(name: K) {
  return (payload?: Payload<K>): void => {
    ipcRenderer.send(channel(name), payload)
  }
}

function on<K extends keyof PillEvents>(name: K) {
  return (listener: (payload: PillEvents[K]) => void): (() => void) => {
    const receive = (_event: Electron.IpcRendererEvent, payload: PillEvents[K]): void => {
      listener(payload)
    }

    ipcRenderer.on(channel(name), receive)

    return () => {
      ipcRenderer.removeListener(channel(name), receive)
    }
  }
}

contextBridge.exposeInMainWorld('openyap', {
  toggle: send('toggle'),
  hover: send('hover'),
  cancel: send('cancel'),
  captureFinished: send('captureFinished'),
  captureDiscarded: send('captureDiscarded'),
  captureFailed: send('captureFailed'),
  dragStart: send('dragStart'),
  dragMove: send('dragMove'),
  dragEnd: send('dragEnd'),
  loaded: send('loaded'),
  onCaptureCommand: on('captureCommand'),
  onSessions: on('sessions'),
  onNotice: on('notice'),
  onSummary: on('summary'),
  onConfigured: on('configured'),
  onHidden: on('hidden'),
  onPlacement: on('placement'),
  onMicrophone: on('microphone'),
  onRecordingSound: on('recordingSound'),
} satisfies OpenYap)
