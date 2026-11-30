import type { DeliveryTarget } from '../../shared/delivery'
import type { RetrySource, SessionId } from '../../shared/session'
import { initialState, nextDeliverable, transition } from './reducer'
import type { DictationState, SessionEvent } from './reducer'

export type Transcriber = (input: { sessionId: SessionId; audioPath: string }) => Promise<string>
export type Cleaner = (input: { sessionId: SessionId; rawText: string }) => Promise<string>
export type Deliverer = (input: { sessionId: SessionId; finalText: string }) => Promise<DeliveryTarget>

export type CommandResult =
  | { ok: true; id: SessionId }
  | { ok: false; reason: 'already-recording' | 'not-recording' | 'not-retryable' }

export type Dictation = {
  retry(source: RetrySource): CommandResult
  start(): CommandResult
  stop(audioPath: string): CommandResult
  cancel(): CommandResult
  close(): Promise<void>
  getState(): DictationState
  subscribe(listener: (state: DictationState) => void): () => void
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function createDictation(deps: {
  transcribe: Transcriber
  clean: Cleaner
  deliver: Deliverer
  yieldFocus?(): Promise<void>
}): Dictation {
  let state = initialState
  let closed = false
  const retried = new Set<SessionId>()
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
      if (retried.has(id)) {
        await deps.yieldFocus?.()
        if (closed) throw new Error('OpenYap is closing')
      }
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
      rawText = await deps.transcribe({ sessionId: id, audioPath })
      if (!rawText.trim()) throw new Error('No speech detected')
    } catch (error) {
      dispatch({ type: 'failed', id, error: errorMessage(error) })
      return
    }
    dispatch({ type: 'transcribed', id, rawText })
    await cleanUp(id, rawText)
  }

  async function cleanUp(id: SessionId, rawText: string): Promise<void> {
    let finalText: string
    try {
      finalText = await deps.clean({ sessionId: id, rawText })
      if (!finalText.trim()) throw new Error('Cleanup returned no text')
    } catch (error) {
      dispatch({ type: 'cleaned', id, finalText: rawText, cleanupError: errorMessage(error) })
      return
    }
    dispatch({ type: 'cleaned', id, finalText, cleanupError: null })
  }

  return {
    retry(source) {
      if (closed) return { ok: false, reason: 'not-retryable' }
      const result = transition(state, { type: 'retried', session: source })
      if (!result.ok) return { ok: false, reason: 'not-retryable' }
      retried.add(source.id)
      dispatch({ type: 'retried', session: source })
      if (source.from === 'audio') void process(source.id, source.audioPath)
      if (source.from === 'transcript') void cleanUp(source.id, source.rawText)
      return { ok: true, id: source.id }
    },
    start() {
      if (state.sessions.some(session => session.state === 'recording')) {
        return { ok: false, reason: 'already-recording' }
      }
      const id = crypto.randomUUID() as SessionId
      dispatch({ type: 'started', id, startedAt: Date.now() })
      return { ok: true, id }
    },
    stop(audioPath) {
      const recording = state.sessions.find(session => session.state === 'recording')
      if (!recording) return { ok: false, reason: 'not-recording' }
      dispatch({ type: 'stopped', audioPath })
      void process(recording.id, audioPath)
      return { ok: true, id: recording.id }
    },
    cancel() {
      const recording = state.sessions.find(session => session.state === 'recording')
      if (!recording) return { ok: false, reason: 'not-recording' }
      dispatch({ type: 'cancelled' })
      return { ok: true, id: recording.id }
    },
    close() {
      closed = true
      if (!state.sessions.some(session => session.state === 'delivering')) return Promise.resolve()
      return new Promise(resolve => {
        const listener = (snapshot: DictationState): void => {
          if (snapshot.sessions.some(session => session.state === 'delivering')) return
          listeners.delete(listener)
          resolve()
        }
        listeners.add(listener)
      })
    },
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}
