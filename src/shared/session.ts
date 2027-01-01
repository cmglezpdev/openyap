import { z } from 'zod'
import type { DeliveryTarget } from './delivery'

export type SessionId = string & { readonly __brand: 'SessionId' }

export const sessionId = z.custom<SessionId>(
  (value): value is SessionId => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value),
)

type Base = { id: SessionId; seq: number; startedAt: number }

// Every state after recording knows when the recording stopped.
type Stopped = Base & { stoppedAt: number }

export type Session =
  | (Base &
      (
        | { state: 'recording' }
        // Cancelled, and its audio is on its way to disk.
        | { state: 'keeping' }
        | { state: 'cancelled'; audioPath: string | null }
      ))
  | (Stopped &
      (
        | { state: 'transcribing'; audioPath: string | null }
        | { state: 'cleaning'; audioPath: string | null; rawText: string }
        | {
            state: 'ready'
            audioPath: string | null
            rawText: string
            finalText: string
            cleanupError: string | null
          }
        | {
            state: 'delivering'
            audioPath: string | null
            rawText: string
            finalText: string
            cleanupError: string | null
          }
        | {
            state: 'delivered'
            audioPath: string | null
            rawText: string
            finalText: string
            cleanupError: string | null
            target: DeliveryTarget
          }
        | { state: 'failed'; audioPath: string | null; error: string; step: 'transcribing' }
        | {
            state: 'failed'
            audioPath: string | null
            error: string
            step: 'delivering'
            rawText: string
            finalText: string
            cleanupError: string | null
          }
      ))

export const recordedSeconds = (session: Session): number | null =>
  'stoppedAt' in session ? (session.stoppedAt - session.startedAt) / 1000 : null
