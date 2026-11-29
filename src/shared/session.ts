import type { DeliveryTarget } from './delivery'

export type SessionId = string & { readonly __brand: 'SessionId' }

type Base = { id: SessionId; seq: number }

export type Session = Base & (
  | { state: 'recording'; startedAt: number }
  | { state: 'transcribing'; audioPath: string }
  | { state: 'cleaning'; audioPath: string; rawText: string }
  | { state: 'ready'; audioPath: string; rawText: string; finalText: string; cleanupError: string | null }
  | { state: 'delivering'; audioPath: string; rawText: string; finalText: string; cleanupError: string | null }
  | { state: 'delivered'; finalText: string; cleanupError: string | null; target: DeliveryTarget }
  | { state: 'cancelled' }
  | { state: 'failed'; audioPath: string; error: string; step: 'transcribing' }
  | {
      state: 'failed'
      audioPath: string
      error: string
      step: 'delivering'
      rawText: string
      finalText: string
    }
)
