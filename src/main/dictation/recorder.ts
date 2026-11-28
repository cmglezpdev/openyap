import type { CaptureCommand, CaptureFailed, CaptureFinished } from '../../shared/ipc'
import type { SessionId } from '../../shared/session'
import type { Dictation } from './dictation'

type Phase =
  | { type: 'idle' }
  | { type: 'capturing'; id: SessionId }
  | { type: 'stopping'; id: SessionId; result: 'pending' | 'saving' }

export function createRecorder(deps: {
  dictation: Dictation
  sendCommand: (command: CaptureCommand) => void
  saveAudio: (input: CaptureFinished) => Promise<string>
  reportError: (error: string) => void
}) {
  let phase: Phase = { type: 'idle' }

  function captureFailed({ id, error }: CaptureFailed): void {
    if (phase.type === 'idle' || phase.id !== id) return
    deps.reportError(error)
    deps.sendCommand({ type: 'cancel', id })
    deps.dictation.cancel()
    phase = { type: 'idle' }
  }

  return {
    toggle(): void {
      switch (phase.type) {
        case 'idle': {
          const started = deps.dictation.start()
          if (!started.ok) return
          phase = { type: 'capturing', id: started.id }
          deps.sendCommand({ type: 'start', id: started.id })
          return
        }
        case 'capturing':
          phase = { type: 'stopping', id: phase.id, result: 'pending' }
          deps.sendCommand({ type: 'stop', id: phase.id })
          return
        case 'stopping':
          return
      }
    },
    cancel(): void {
      if (phase.type !== 'capturing') return
      deps.sendCommand({ type: 'cancel', id: phase.id })
      deps.dictation.cancel()
      phase = { type: 'idle' }
    },
    async captureFinished(input: CaptureFinished): Promise<void> {
      if (phase.type !== 'stopping' || phase.id !== input.id || phase.result !== 'pending') return
      phase = { type: 'stopping', id: input.id, result: 'saving' }
      try {
        const audioPath = await deps.saveAudio(input)
        if (phase.type !== 'stopping' || phase.id !== input.id) return
        deps.dictation.stop(audioPath)
        phase = { type: 'idle' }
      } catch {
        captureFailed({ id: input.id, error: 'Could not save audio' })
      }
    },
    captureFailed,
  }
}
