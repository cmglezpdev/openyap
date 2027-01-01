import type {
  CaptureCommand,
  CaptureDiscarded,
  CaptureFailed,
  CaptureFinished,
  StartCue,
} from '@shared/ipc'
import type { SessionId } from '@shared/session'
import type { Dictation } from './dictation'

type Phase =
  | { type: 'idle' }
  | { type: 'capturing'; id: SessionId }
  | { type: 'stopping'; id: SessionId; stoppedAt: number; result: 'pending' | 'saving' }

export const recorderTimeouts = {
  /** How long a stop, or a cancel that keeps the audio, waits for the pill to hand it over. */
  stopMs: 10_000,
  /** How long the recorder waits for the audio file before it goes on without it. */
  saveMs: 10_000,
} as const

export function createRecorder(deps: {
  dictation: Dictation
  keepCancelled: () => boolean
  sendCommand: (command: CaptureCommand) => void
  saveAudio: (input: CaptureFinished) => Promise<string>
  reportError: (error: string) => void
  logError: (msg: string, error?: unknown) => void
}) {
  let phase: Phase = { type: 'idle' }
  // The pill drops a command that arrives before its page has loaded.
  let loaded = false
  // Cancelled recordings whose audio the pill has yet to hand over.
  const awaitingAudio = new Set<SessionId>()

  function captureFailed({ id, error }: CaptureFailed): void {
    if (awaitingAudio.delete(id)) {
      deps.logError('The cancelled recording was not kept', error)
      keepAudio(id, null)

      return
    }
    if (phase.type === 'idle' || phase.id !== id) return
    // The audio already reached main, so a late capture failure cannot lose it.
    if (phase.type === 'stopping' && phase.result === 'saving') return

    deps.reportError(error)
    deps.sendCommand({ type: 'cancel', id, keep: false })
    deps.dictation.cancel()
    phase = { type: 'idle' }
  }

  function start(cue: StartCue = 'now'): SessionId | null {
    if (phase.type !== 'idle' || !loaded) return null

    const started = deps.dictation.start()

    if (!started.ok) return null

    phase = { type: 'capturing', id: started.id }
    deps.sendCommand({ type: 'start', id: started.id, cue })

    return started.id
  }

  function stop(id: SessionId): void {
    if (phase.type !== 'capturing' || phase.id !== id) return

    phase = { type: 'stopping', id, stoppedAt: Date.now(), result: 'pending' }
    deps.sendCommand({ type: 'stop', id })

    setTimeout(() => {
      if (phase.type === 'stopping' && phase.id === id && phase.result === 'pending')
        captureFailed({ id, error: 'Recording did not finish' })
    }, recorderTimeouts.stopMs)
  }

  function cancel(id?: SessionId): void {
    if (phase.type !== 'capturing' || (id && phase.id !== id)) return

    const keep = deps.keepCancelled()
    const cancelled = phase.id

    deps.sendCommand({ type: 'cancel', id: cancelled, keep })
    deps.dictation.cancel(keep)
    phase = { type: 'idle' }
    if (!keep) return

    awaitingAudio.add(cancelled)

    setTimeout(() => {
      if (awaitingAudio.has(cancelled))
        captureFailed({ id: cancelled, error: 'Recording did not finish' })
    }, recorderTimeouts.stopMs)
  }

  /** The saved file's path, or null when it could not be saved in time. */
  async function save(input: CaptureFinished): Promise<string | null> {
    let timer: ReturnType<typeof setTimeout> | undefined

    // A capture failure cannot end the save, so a save that never settles must not hold the recorder.
    const tooSlow = new Promise<null>((resolve) => {
      timer = setTimeout(resolve, recorderTimeouts.saveMs, null)
    })

    try {
      const path = await Promise.race([deps.saveAudio(input), tooSlow])

      if (path === null) deps.logError('Saving the recording took too long')

      return path
    } catch (error) {
      deps.logError('Saving the recording failed', error)

      return null
    } finally {
      clearTimeout(timer)
    }
  }

  function keepAudio(id: SessionId, audioPath: string | null): void {
    if (audioPath === null) deps.reportError('The cancelled dictation could not be saved')

    deps.dictation.keepAudio(id, audioPath)
  }

  return {
    start,
    stop,
    cancel,
    toggle(): void {
      if (phase.type === 'idle') start('now')
      else if (phase.type === 'capturing') stop(phase.id)
    },
    async captureFinished(input: CaptureFinished): Promise<void> {
      if (awaitingAudio.delete(input.id)) {
        keepAudio(input.id, await save(input))

        return
      }
      if (phase.type !== 'stopping' || phase.id !== input.id || phase.result !== 'pending') return

      const { stoppedAt } = phase

      phase = { type: 'stopping', id: input.id, stoppedAt, result: 'saving' }

      const path = await save(input)

      deps.dictation.stop(path ?? input.audio, stoppedAt)
      phase = { type: 'idle' }
    },
    captureDiscarded({ id }: CaptureDiscarded): void {
      if (awaitingAudio.delete(id)) deps.dictation.keepAudio(id, null)
    },
    captureFailed,
    captureLoaded(): void {
      loaded = true
    },
    captureClosed(): void {
      loaded = false
      for (const id of [...awaitingAudio]) captureFailed({ id, error: 'Capture process closed' })
      if (phase.type !== 'idle') captureFailed({ id: phase.id, error: 'Capture process closed' })
    },
  }
}
