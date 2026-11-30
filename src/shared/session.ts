import { z } from 'zod'
import type { DeliveryTarget } from './delivery'

export type SessionId = string & { readonly __brand: 'SessionId' }

export const sessionId = z.custom<SessionId>((value): value is SessionId =>
  typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value))

type Base = { id: SessionId; seq: number; startedAt: number }

export type Session = Base & (
  | { state: 'recording' }
  | { state: 'transcribing'; audioPath: string }
  | { state: 'cleaning'; audioPath: string; rawText: string }
  | { state: 'ready'; audioPath: string; rawText: string; finalText: string; cleanupError: string | null }
  | { state: 'delivering'; audioPath: string; rawText: string; finalText: string; cleanupError: string | null }
  | { state: 'delivered'; audioPath: string; rawText: string; finalText: string; cleanupError: string | null; target: DeliveryTarget }
  | { state: 'cancelled' }
  | { state: 'failed'; audioPath: string; error: string; step: 'transcribing' }
  | {
      state: 'failed'
      audioPath: string
      error: string
      step: 'delivering'
      rawText: string
      finalText: string
      cleanupError: string | null
    }
)

export type RetrySource = { id: SessionId; startedAt: number; audioPath: string } & (
  | { from: 'audio' }
  | { from: 'transcript'; rawText: string }
  | { from: 'text'; rawText: string; finalText: string; cleanupError: string | null }
)
