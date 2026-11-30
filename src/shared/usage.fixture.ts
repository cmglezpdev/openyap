import type { NewUsageRecord } from './usage'

export const proxyUsageRow: NewUsageRecord = {
  sessionId: null,
  kind: 'transcription',
  createdAt: '2026-03-02T09:30:00Z',
  provider: 'gateway',
  model: 'openai/whisper-1',
  text: 'Meeting notes from the proxy',
  elapsedMs: null,
  audioSeconds: 12.5,
  inputTokens: null,
  outputTokens: null,
  costUsd: 0.0006,
  words: 5,
}
