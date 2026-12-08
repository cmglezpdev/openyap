import type { DeliveryTarget } from '@shared/delivery'
import type { SessionId } from '@shared/session'
import { initialState, nextDeliverable, transition } from './reducer'
import type { DictationState, SessionEvent } from './reducer'

export type Transcriber = (input: { sessionId: SessionId; audioPath: string }) => Promise<string>
export type Cleaner = (input: { sessionId: SessionId; rawText: string }) => Promise<string>

export type Deliverer = (input: {
  sessionId: SessionId
  finalText: string
}) => Promise<DeliveryTarget>

export type CommandResult =
  { ok: true; id: SessionId } | { ok: false; reason: 'already-recording' | 'not-recording' }

export type Dictation = {
  start(): CommandResult
  // stoppedAt is when the user stopped, before the audio was saved.
  stop(audioPath: string, stoppedAt?: number): CommandResult
  cancel(): CommandResult
  close(): Promise<void>
  getState(): DictationState
  subscribe(listener: (state: DictationState) => void): () => void
}

// The model test loads this file alone, so it keeps its own copy instead of importing the shared helper.
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** The transcript of a recording. One with no words means nobody spoke. */
export async function transcript(
  transcribe: Transcriber,
  input: Parameters<Transcriber>[0],
): Promise<string> {
  const rawText = await transcribe(input)

  if (!rawText.trim()) throw new Error('No speech detected')

  return rawText
}

/** The cleaned text. A cleanup that returns no words counts as a failed cleanup. */
export async function cleaned(clean: Cleaner, input: Parameters<Cleaner>[0]): Promise<string> {
  const finalText = await clean(input)

  if (!finalText.trim()) throw new Error('Cleanup returned no text')

  return finalText
}

export function createDictation(deps: {
  transcribe: Transcriber
  clean: Cleaner
  deliver: Deliverer
}): Dictation {
  let state = initialState
  let closed = false
  const listeners = new Set<(state: DictationState) => void>()

  function dispatch(event: SessionEvent): void {
    const result = transition(state, event)

    if (!result.ok) throw new Error(`Rejected internal event ${event.type}: ${result.reason}`)

    state = result.state

    for (const listener of [...listeners]) {
      try {
        listener(result.state)
      } catch {
        continue
      }
    }

    const next = closed ? null : nextDeliverable(state)

    if (next) {
      dispatch({ type: 'deliveryStarted', id: next.id })
      void deliver(next.id, next.finalText)
    }
  }

  async function deliver(id: SessionId, finalText: string): Promise<void> {
    let target: DeliveryTarget

    try {
      target = await deps.deliver({ sessionId: id, finalText })
    } catch (error) {
      dispatch({ type: 'failed', id, error: errorMessage(error) })

      return
    }

    dispatch({ type: 'delivered', id, target })
  }

  async function process(id: SessionId, audioPath: string): Promise<void> {
    let rawText: string

    try {
      rawText = await transcript(deps.transcribe, { sessionId: id, audioPath })
    } catch (error) {
      dispatch({ type: 'failed', id, error: errorMessage(error) })

      return
    }

    dispatch({ type: 'transcribed', id, rawText })

    let finalText: string

    try {
      finalText = await cleaned(deps.clean, { sessionId: id, rawText })
    } catch (error) {
      dispatch({ type: 'cleaned', id, finalText: rawText, cleanupError: errorMessage(error) })

      return
    }

    dispatch({ type: 'cleaned', id, finalText, cleanupError: null })
  }

  return {
    start() {
      if (state.sessions.some((session) => session.state === 'recording')) {
        return { ok: false, reason: 'already-recording' }
      }

      const id = crypto.randomUUID() as SessionId

      dispatch({ type: 'started', id, startedAt: Date.now() })

      return { ok: true, id }
    },
    stop(audioPath, stoppedAt = Date.now()) {
      const recording = state.sessions.find((session) => session.state === 'recording')

      if (!recording) return { ok: false, reason: 'not-recording' }

      dispatch({ type: 'stopped', audioPath, stoppedAt })
      void process(recording.id, audioPath)

      return { ok: true, id: recording.id }
    },
    cancel() {
      const recording = state.sessions.find((session) => session.state === 'recording')

      if (!recording) return { ok: false, reason: 'not-recording' }

      dispatch({ type: 'cancelled' })

      return { ok: true, id: recording.id }
    },
    close() {
      closed = true
      if (!state.sessions.some((session) => session.state === 'delivering'))
        return Promise.resolve()

      return new Promise((resolve) => {
        const listener = (snapshot: DictationState): void => {
          if (snapshot.sessions.some((session) => session.state === 'delivering')) return

          listeners.delete(listener)
          resolve()
        }

        listeners.add(listener)
      })
    },
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },
  }
}
