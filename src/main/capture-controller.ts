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

function createNoticeQueue(publish: () => void) {
  let queue: PillNotice[] = []
  let hovered = false
  let hoverSetup = false
  let timer: ReturnType<typeof setTimeout> | null = null
  const head = (): PillNotice | null => queue[0] ?? null

  function clearTimer(): void {
    if (timer) clearTimeout(timer)

    timer = null
  }

  function startTimer(): void {
    clearTimer()
    if (head() && !hovered) timer = setTimeout(dismissHead, noticeLifetimeMs)
  }

  function dismissHead(): void {
    queue.shift()
    hoverSetup = false
    startTimer()
    publish()
  }

  return {
    head,
    push(notice: PillNotice): void {
      if (queue.some((item) => item.kind === notice.kind && item.message === notice.message)) return

      queue.push(notice)

      if (queue.length === 1) {
        startTimer()
        publish()
      }
    },
    dropSetup(): void {
      const before = head()

      queue = queue.filter((notice) => notice.kind !== 'setup')
      hoverSetup = false

      if (before !== head()) {
        startTimer()
        publish()
      }
    },
    hover(value: boolean, unconfigured: boolean): void {
      if (hovered === value) return

      hovered = value

      if (hovered && unconfigured && !head()) {
        queue.push(setupNotice)
        hoverSetup = true
        publish()
      }

      if (!hovered && hoverSetup) dismissHead()
      else startTimer()
    },
    dispose: clearTimer,
  }
}

export function createCaptureController(deps: {
  dictation: Dictation
  settings: Pick<SettingsStore, 'get' | 'subscribe'>
  sendCommand(command: CaptureCommand): void
  saveAudio: Parameters<typeof createRecorder>[0]['saveAudio']
  removeAudio(path: string): Promise<void>
  publish(snapshot: PillSnapshot): void
}) {
  const notices = createNoticeQueue(publish)
  let previous = deps.dictation.getState().sessions
  const configured = (): boolean => deps.settings.get().models.transcription !== null

  function publish(): void {
    deps.publish({
      sessions: deps.dictation.getState().sessions,
      notice: notices.head(),
      configured: configured(),
      recordingSound: deps.settings.get().recordingSound,
    })
  }

  const recorder = createRecorder({
    dictation: deps.dictation,
    sendCommand: deps.sendCommand,
    saveAudio: deps.saveAudio,
    reportError: (message) => {
      notices.push({ kind: 'error', message })
    },
  })

  const offSessions = deps.dictation.subscribe((state) => {
    const before = previous

    previous = state.sessions

    for (const session of state.sessions) {
      const last = before.find((item) => item.id === session.id)

      if (session.state === last?.state) continue
      if (session.state === 'failed') notices.push({ kind: 'error', message: session.error })
      if (session.state !== 'delivered') continue
      if (session.cleanupError !== null) {
        notices.push({
          kind: 'error',
          message: `Cleanup failed: ${session.cleanupError}. The raw transcript was pasted.`,
        })
      } else if (last && 'audioPath' in last) {
        void deps.removeAudio(last.audioPath).catch(() => {
          notices.push({ kind: 'error', message: 'Could not delete audio recording' })
        })
      }
    }

    publish()
  })

  const offSettings = deps.settings.subscribe(() => {
    if (configured()) notices.dropSetup()

    publish()
  })

  const recording = (): boolean =>
    deps.dictation.getState().sessions.some((session) => session.state === 'recording')

  function toggle(): boolean {
    notices.dropSetup()

    if (!configured() && !recording()) {
      notices.push(setupNotice)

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
      notices.dropSetup()
      if (configured()) return recorder.start('after-hold')

      notices.push(setupNotice)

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
      notices.hover(hovered, !configured())
    },
    cancel: recorder.cancel,
    captureFinished: recorder.captureFinished,
    captureFailed: recorder.captureFailed,
    loaded: publish,
    dispose(): void {
      notices.dispose()
      offSessions()
      offSettings()
    },
  }
}
