import type { DeliveryTarget } from '../../shared/delivery'
import type { RetrySource, Session, SessionId } from '../../shared/session'

export type DictationState = {
  readonly sessions: readonly Session[]
  readonly nextSeq: number
}

export const initialState: DictationState = { sessions: [], nextSeq: 1 }

export type SessionEvent =
  | { type: 'retried'; session: RetrySource }
  | { type: 'started'; id: SessionId; startedAt: number }
  | { type: 'stopped'; audioPath: string }
  | { type: 'cancelled' }
  | { type: 'transcribed'; id: SessionId; rawText: string }
  | { type: 'cleaned'; id: SessionId; finalText: string; cleanupError: string | null }
  | { type: 'deliveryStarted'; id: SessionId }
  | { type: 'delivered'; id: SessionId; target: DeliveryTarget }
  | { type: 'failed'; id: SessionId; error: string }

export type Rejection = 'already-recording' | 'not-recording' | 'invalid-transition'
export type Transition =
  | { ok: true; state: DictationState }
  | { ok: false; reason: Rejection }

export function nextDeliverable(state: DictationState): (Session & { state: 'ready' }) | null {
  for (const session of state.sessions) {
    switch (session.state) {
      case 'delivered':
      case 'cancelled':
      case 'failed':
        continue
      case 'ready':
        return session
      case 'recording':
      case 'transcribing':
      case 'cleaning':
      case 'delivering':
        return null
      default: {
        const exhaustive: never = session
        return exhaustive
      }
    }
  }
  return null
}

function updateSession(session: Session, event: SessionEvent): Session | null {
  const { id, seq, startedAt } = session
  switch (session.state) {
    case 'recording':
      if (event.type === 'stopped') {
        return { id, seq, startedAt, state: 'transcribing', audioPath: event.audioPath }
      }
      if (event.type === 'cancelled') return { id, seq, startedAt, state: 'cancelled' }
      return null
    case 'transcribing':
      if (event.type === 'transcribed') {
        return { ...session, state: 'cleaning', rawText: event.rawText }
      }
      if (event.type === 'failed') {
        return { ...session, state: 'failed', step: 'transcribing', error: event.error }
      }
      return null
    case 'cleaning':
      if (event.type === 'cleaned') {
        return { ...session, state: 'ready', finalText: event.finalText, cleanupError: event.cleanupError }
      }
      return null
    case 'ready':
      return event.type === 'deliveryStarted' ? { ...session, state: 'delivering' } : null
    case 'delivering':
      if (event.type === 'delivered') {
        return { ...session, state: 'delivered', target: event.target }
      }
      if (event.type === 'failed') {
        return { ...session, state: 'failed', step: 'delivering', error: event.error }
      }
      return null
    case 'delivered':
    case 'cancelled':
    case 'failed':
      return null
    default: {
      const exhaustive: never = session
      return exhaustive
    }
  }
}

export function transition(state: DictationState, event: SessionEvent): Transition {
  let target: Session | undefined
  switch (event.type) {
    case 'retried': {
      const source = event.session
      const previous = state.sessions.find(session => session.id === source.id)
      if (previous && previous.state !== 'failed') return { ok: false, reason: 'invalid-transition' }
      const base = { id: source.id, startedAt: source.startedAt, audioPath: source.audioPath, seq: state.nextSeq }
      let retried: Session
      switch (source.from) {
        case 'audio': retried = { ...base, state: 'transcribing' }; break
        case 'transcript': retried = { ...base, state: 'cleaning', rawText: source.rawText }; break
        case 'text': retried = { ...base, state: 'ready', rawText: source.rawText, finalText: source.finalText, cleanupError: source.cleanupError }; break
        default: {
          const exhaustive: never = source
          return exhaustive
        }
      }
      return { ok: true, state: { sessions: [...state.sessions.filter(session => session.id !== source.id), retried], nextSeq: state.nextSeq + 1 } }
    }
    case 'started':
      if (state.sessions.some(session => session.state === 'recording')) {
        return { ok: false, reason: 'already-recording' }
      }
      if (state.sessions.some(session => session.id === event.id)) {
        return { ok: false, reason: 'invalid-transition' }
      }
      return {
        ok: true,
        state: {
          sessions: [...state.sessions, {
            id: event.id, seq: state.nextSeq, state: 'recording', startedAt: event.startedAt,
          }],
          nextSeq: state.nextSeq + 1,
        },
      }
    case 'stopped':
    case 'cancelled':
      target = state.sessions.find(session => session.state === 'recording')
      if (!target) return { ok: false, reason: 'not-recording' }
      break
    case 'deliveryStarted':
      target = nextDeliverable(state) ?? undefined
      if (target?.id !== event.id) return { ok: false, reason: 'invalid-transition' }
      break
    case 'transcribed':
    case 'cleaned':
    case 'delivered':
    case 'failed':
      target = state.sessions.find(session => session.id === event.id)
      break
    default: {
      const exhaustive: never = event
      return exhaustive
    }
  }
  if (!target) return { ok: false, reason: 'invalid-transition' }
  const updated = updateSession(target, event)
  if (!updated) return { ok: false, reason: 'invalid-transition' }
  return {
    ok: true,
    state: {
      ...state,
      sessions: state.sessions.map(session => session === target ? updated : session),
    },
  }
}
