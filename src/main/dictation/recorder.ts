import type { CaptureCommand, CaptureFailed, CaptureFinished, StartCue } from '@shared/ipc'
import type { SessionId } from '@shared/session'
import type { Dictation } from './dictation'

type Phase =
  | { type: 'idle' }
  | { type: 'capturing'; id: SessionId }
  | { type: 'stopping'; id: SessionId; stoppedAt: number; result: 'pending' | 'saving' }

export const recorderTimeouts = {
  /** How long a stop waits for the pill to hand over the audio. */
  stopMs: 10_000,
  /** How long the recorder waits for the audio file before it transcribes the audio in memory. */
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
  // Cancelled recordings whose audio the pill may still hand over.
  const awaitingAudio = new Set<SessionId>()

  function captureFailed({ id, error }: CaptureFailed): void {
    if (awaitingAudio.delete(id)) {
      deps.logError('The cancelled recording was not kept', error)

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

    if (keep) awaitingAudio.add(phase.id)

    deps.sendCommand({ type: 'cancel', id: phase.id, keep })
    deps.dictation.cancel()
    phase = { type: 'idle' }
  }

  async function keepAudio(input: CaptureFinished): Promise<void> {
    let audioPath: string

    try {
      audioPath = await deps.saveAudio(input)
    } catch (error) {
      deps.logError('Saving the cancelled recording failed', error)
      deps.reportError('The cancelled dictation could not be saved')

      return
    }

    deps.dictation.keepAudio(input.id, audioPath)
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
      if (awaitingAudio.delete(input.id)) return keepAudio(input)
      if (phase.type !== 'stopping' || phase.id !== input.id || phase.result !== 'pending') return

      const { stoppedAt } = phase

      phase = { type: 'stopping', id: input.id, stoppedAt, result: 'saving' }

      let audio: string | Uint8Array = input.audio
      let timer: ReturnType<typeof setTimeout> | undefined

      // A capture failure cannot end the save, so a save that never settles must not hold the recorder.
      const tooSlow = new Promise<null>((resolve) => {
        timer = setTimeout(resolve, recorderTimeouts.saveMs, null)
      })

      try {
        const path = await Promise.race([deps.saveAudio(input), tooSlow])

        if (path === null) deps.logError('Saving the recording took too long')
        else audio = path
      } catch (error) {
        deps.logError('Saving the recording failed', error)
      } finally {
        clearTimeout(timer)
      }

      deps.dictation.stop(audio, stoppedAt)
      phase = { type: 'idle' }
    },
    captureFailed,
    captureLoaded(): void {
      loaded = true
    },
    captureClosed(): void {
      loaded = false
      awaitingAudio.clear()
      if (phase.type !== 'idle') captureFailed({ id: phase.id, error: 'Capture process closed' })
    },
  }
}
