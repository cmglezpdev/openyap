import type { HotkeyEvent } from '@shared/hotkeys'
import type { CaptureCommand, PillEvents } from '@shared/ipc'
import { doneSummary, presentationOf } from '@shared/pill'
import type { DoneSummary, PillNotice } from '@shared/pill'
import type { Dictation } from '@main/dictation/dictation'
import { createRecorder } from '@main/dictation/recorder'
import { isPageAction } from '@main/hotkeys/pages'
import { createHotkeySession } from '@main/hotkeys/session'
import type { SettingsStore } from '@main/storage/settings'
import type { Usage } from '@main/storage/usage'
import { errorMessage } from '@shared/lib/error-message'
import { log } from '@main/app/log'

export const noticeLifetimeMs = 3000
export const summaryLifetimeMs = 2000

const setupNotice: PillNotice = {
  kind: 'setup',
  message: 'Choose a speech to text model first.',
}

export type PillSnapshot = Pick<
  PillEvents,
  'sessions' | 'summary' | 'notice' | 'configured' | 'microphone' | 'recordingSound' | 'hidden'
>

function createNoticeQueue(publish: () => void) {
  let queue: PillNotice[] = []
  let hovered = false
  // Only a pointer that moves while a notice shows holds it. One resting where the user clicked ✓ does not.
  let held = false
  let hoverSetup = false
  let timer: ReturnType<typeof setTimeout> | null = null
  const head = (): PillNotice | null => queue[0] ?? null

  function clearTimer(): void {
    if (timer) clearTimeout(timer)

    timer = null
  }

  function startTimer(): void {
    clearTimer()
    if (head() && !held) timer = setTimeout(dismissHead, noticeLifetimeMs)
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
        // The renderer forgets the hover when a notice appears, and so does the queue, so the next move holds it.
        hovered = false
        held = false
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
      held = value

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
  forSession: Usage['forSession']
  pasteLast(): Promise<void>
  sendCommand(command: CaptureCommand): void
  saveAudio: Parameters<typeof createRecorder>[0]['saveAudio']
  publish(snapshot: PillSnapshot): void
}) {
  const notices = createNoticeQueue(publish)
  let summary: DoneSummary | null = null
  let summaryTimer: ReturnType<typeof setTimeout> | null = null

  function clearSummary(): void {
    if (summaryTimer !== null) clearTimeout(summaryTimer)

    summaryTimer = null
    summary = null
  }

  let replay: Promise<void> | null = null
  let quitting = false
  let hidden = false
  let previous = deps.dictation.getState().sessions
  const configured = (): boolean => deps.settings.get().models.transcription !== null

  function publish(): void {
    const sessions = deps.dictation.getState().sessions
    const notice = notices.head()
    const settings = deps.settings.get()

    hidden =
      (settings.pillPosition === 'notch' || settings.hideIdlePill) &&
      presentationOf(sessions).kind === 'idle' &&
      notice === null &&
      summary === null

    if (hidden) notices.hover(false, !configured())

    deps.publish({
      sessions,
      summary,
      notice,
      hidden,
      configured: configured(),
      microphone: settings.microphone,
      recordingSound: settings.recordingSound,
    })
  }

  const recorder = createRecorder({
    dictation: deps.dictation,
    keepCancelled: () => deps.settings.get().keepCancelled,
    sendCommand: deps.sendCommand,
    saveAudio: deps.saveAudio,
    reportError: (message) => {
      log.error('Recording failed', undefined, { error: message })
      notices.push({ kind: 'error', message })
    },
    logError: log.error,
  })

  const offSessions = deps.dictation.subscribe((state) => {
    const before = previous

    previous = state.sessions

    for (const session of state.sessions) {
      const last = before.find((item) => item.id === session.id)

      if (session.state === last?.state) continue
      if (session.state === 'failed') notices.push({ kind: 'error', message: session.error })
      if (session.state === 'recording') clearSummary()
      if (session.state !== 'delivered') continue
      if (deps.settings.get().pillPosition === 'notch') {
        clearSummary()

        summary = doneSummary(deps.forSession(session.id), {
          cleaned: session.cleanupError === null,
        })

        summaryTimer = setTimeout(() => {
          clearSummary()
          publish()
        }, summaryLifetimeMs)
      }
      if (session.cleanupError !== null) {
        notices.push({
          kind: 'error',
          message: `Cleanup failed: ${session.cleanupError}. The raw transcript was pasted.`,
        })
      }
    }

    publish()
  })

  const offSettings = deps.settings.subscribe(() => {
    if (deps.settings.get().pillPosition !== 'notch') clearSummary()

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
      if (isPageAction(event.action)) return

      if (event.action === 'pasteLast') {
        if (
          event.phase !== 'down' ||
          quitting ||
          replay ||
          deps.dictation.getState().sessions.some((session) => session.state === 'delivering')
        )
          return

        replay = deps
          .pasteLast()
          .catch((error: unknown) => {
            notices.push({
              kind: 'error',
              message: errorMessage(error),
            })
          })
          .finally(() => {
            replay = null
          })

        return
      }

      hotkeys.handle({ ...event, action: event.action })
    },
    // Quit waits for a replay so the deliverer can put the old clipboard back, and refuses new ones.
    async closePasteLast(): Promise<void> {
      quitting = true
      await replay
    },
    hover(hovered: boolean): void {
      notices.hover(hovered && !hidden, !configured())
    },
    cancel: recorder.cancel,
    captureFinished: recorder.captureFinished,
    captureDiscarded: recorder.captureDiscarded,
    captureFailed: recorder.captureFailed,
    loaded(): void {
      recorder.captureLoaded()
      publish()
    },
    captureClosed: recorder.captureClosed,
    dispose(): void {
      clearSummary()
      notices.dispose()
      offSessions()
      offSettings()
    },
  }
}
