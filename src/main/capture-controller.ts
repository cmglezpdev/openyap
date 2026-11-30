import type { HotkeyEvent } from '@shared/hotkeys'
import type { CaptureCommand, PillEvents } from '@shared/ipc'
import type { PillNotice } from '@shared/pill'
import type { Dictation } from './dictation/dictation'
import { createRecorder } from './dictation/recorder'
import { createHotkeySession } from './hotkey-session'
import type { SettingsStore } from './storage/settings'

export const noticeLifetimeMs = 6000

const setupNotice: PillNotice = {
  kind: 'setup',
  message: 'Set up a transcription API key in Settings first.',
}

export type PillSnapshot = Pick<PillEvents, 'sessions' | 'notice' | 'configured' | 'recordingSound'>

export function createCaptureController(deps: {
  dictation: Dictation
  settings: Pick<SettingsStore, 'get' | 'subscribe'>
  sendCommand(command: CaptureCommand): void
  saveAudio: Parameters<typeof createRecorder>[0]['saveAudio']
  removeAudio(path: string): Promise<void>
  publish(snapshot: PillSnapshot): void
}) {
  let notice: PillNotice | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let previous = deps.dictation.getState().sessions
  const configured = (): boolean => deps.settings.get().models.transcription !== null

  const publish = (): void => {
    deps.publish({
      sessions: deps.dictation.getState().sessions,
      notice,
      configured: configured(),
      recordingSound: deps.settings.get().recordingSound,
    })
  }

  function setNotice(value: PillNotice | null, expire = true): void {
    if (timer) clearTimeout(timer)

    timer = null
    notice = value
    if (value && expire)
      timer = setTimeout(() => {
        setNotice(null)
      }, noticeLifetimeMs)

    publish()
  }

  const recorder = createRecorder({
    dictation: deps.dictation,
    sendCommand: deps.sendCommand,
    saveAudio: deps.saveAudio,
    reportError: (message) => {
      setNotice({ kind: 'error', message })
    },
  })

  const offSessions = deps.dictation.subscribe((state) => {
    const before = previous

    previous = state.sessions

    for (const session of state.sessions) {
      const last = before.find((item) => item.id === session.id)

      if (session.state === last?.state) continue
      if (session.state === 'failed') setNotice({ kind: 'error', message: session.error })
      if (session.state !== 'delivered') continue
      if (session.cleanupError !== null) {
        setNotice({
          kind: 'error',
          message: `Cleanup failed: ${session.cleanupError}. The raw transcript was pasted.`,
        })
      } else if (last && 'audioPath' in last) {
        void deps.removeAudio(last.audioPath).catch(() => {
          setNotice({ kind: 'error', message: 'Could not delete audio recording' })
        })
      }
    }

    publish()
  })

  const offSettings = deps.settings.subscribe(() => {
    if (configured() && notice?.kind === 'setup') setNotice(null)
    else publish()
  })

  const recording = (): boolean =>
    deps.dictation.getState().sessions.some((session) => session.state === 'recording')

  function toggle(): boolean {
    setNotice(null)

    if (!configured() && !recording()) {
      setNotice(setupNotice)

      return false
    }

    recorder.toggle()

    return true
  }

  const hotkeys = createHotkeySession({
    toggle() {
      toggle()
    },
    recording,
    start() {
      setNotice(null)
      if (configured()) return recorder.start('after-hold')

      setNotice(setupNotice)

      return null
    },
    stop: recorder.stop,
    cancel: recorder.cancel,
  })

  return {
    toggle,
    hotkey(event: HotkeyEvent): void {
      hotkeys.handle(event)
    },
    hover(hovered: boolean): void {
      if (hovered && !configured() && !notice) setNotice(setupNotice, false)
      else if (!hovered && notice?.kind === 'setup' && !timer) setNotice(null)
    },
    cancel: recorder.cancel,
    captureFinished: recorder.captureFinished,
    captureFailed: recorder.captureFailed,
    loaded: publish,
    dispose(): void {
      if (timer) clearTimeout(timer)

      offSessions()
      offSettings()
    },
  }
}
