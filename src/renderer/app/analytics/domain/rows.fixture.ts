import { localDate } from '@/analytics/domain/dates'
import { prepare } from '@/analytics/domain/rows'
import type { UsageRow } from '@/analytics/domain/rows'
import { sessionId } from '@shared/session'
import type { UsageEntry } from '@shared/usage'

export const session = (id: number) =>
  sessionId.parse(`00000000-0000-0000-0000-${String(id).padStart(12, '0')}`)

export const entry = (overrides: Partial<UsageEntry> = {}): UsageEntry => ({
  id: 1,
  sessionId: session(1),
  kind: 'transcription',
  createdAt: new Date(2026, 9, 1, 12).toISOString(),
  provider: 'gateway',
  model: 'openai/whisper-1',
  text: 'Complete result',
  elapsedMs: 400,
  audioSeconds: 60,
  words: 2,
  costUsd: 0.01,
  inputTokens: null,
  outputTokens: null,
  target: { bundleId: 'com.editor', appName: 'Editor', project: 'OpenYap' },
  ...overrides,
})

export const rowsOf = (...overrides: Partial<UsageEntry>[]): UsageRow[] =>
  prepare(overrides.map(entry))

/** The fields of a request at local midnight. */
export const on = (day: string): Partial<UsageEntry> => ({
  createdAt: localDate(day).toISOString(),
})
