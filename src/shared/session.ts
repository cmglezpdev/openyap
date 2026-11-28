export type SessionId = string & { readonly __brand: 'SessionId' }

type Base = { id: SessionId; seq: number }

export type Session = Base & (
  | { state: 'recording'; startedAt: number }
  | { state: 'transcribing'; audioPath: string }
  | { state: 'cleaning'; audioPath: string; rawText: string }
  | { state: 'ready'; audioPath: string; rawText: string; finalText: string }
  | { state: 'delivering'; audioPath: string; rawText: string; finalText: string }
  | { state: 'delivered'; finalText: string }
  | { state: 'cancelled' }
  | { state: 'failed'; audioPath: string; error: string; step: 'transcribing' }
  | { state: 'failed'; audioPath: string; error: string; step: 'cleaning'; rawText: string }
  | {
      state: 'failed'
      audioPath: string
      error: string
      step: 'delivering'
      rawText: string
      finalText: string
    }
)
