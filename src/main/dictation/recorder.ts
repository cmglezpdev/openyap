import type { CaptureCommand, CaptureFailed, CaptureFinished, StartCue } from '@shared/ipc'
import type { SessionId } from '@shared/session'
import type { Dictation } from './dictation'

type Phase =
  | { type: 'idle' }
  | { type: 'capturing'; id: SessionId }
  | { type: 'stopping'; id: SessionId; stoppedAt: number; result: 'pending' | 'saving' }

export function createRecorder(deps: {
  dictation: Dictation
  sendCommand: (command: CaptureCommand) => void
  saveAudio: (input: CaptureFinished) => Promise<string>
  reportError: (error: string) => void
}) {
  let phase: Phase = { type: 'idle' }

  function fail(id: SessionId, error: string): void {
    deps.reportError(error)
    deps.sendCommand({ type: 'cancel', id })
    deps.dictation.cancel()
    phase = { type: 'idle' }
  }

  function captureFailed({ id, error }: CaptureFailed): void {
    if (phase.type === 'idle' || phase.id !== id) return
    // The audio already reached main, so a late capture failure cannot lose it.
    if (phase.type === 'stopping' && phase.result === 'saving') return

    fail(id, error)
  }

  function start(cue: StartCue = 'now'): SessionId | null {
    if (phase.type !== 'idle') return null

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
  }

  function cancel(id?: SessionId): void {
    if (phase.type !== 'capturing' || (id && phase.id !== id)) return

    deps.sendCommand({ type: 'cancel', id: phase.id })
    deps.dictation.cancel()
    phase = { type: 'idle' }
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
      if (phase.type !== 'stopping' || phase.id !== input.id || phase.result !== 'pending') return

      const { stoppedAt } = phase

      phase = { type: 'stopping', id: input.id, stoppedAt, result: 'saving' }

      try {
        const audioPath = await deps.saveAudio(input)

        deps.dictation.stop(audioPath, stoppedAt)
        phase = { type: 'idle' }
      } catch {
        fail(input.id, 'Could not save audio')
      }
    },
    captureFailed,
  }
}
