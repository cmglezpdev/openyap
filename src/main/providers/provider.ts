import type { ModelInfo } from '@shared/providers'
import type { UsageRecord } from '@shared/usage'

type Usage = Pick<UsageRecord, 'inputTokens' | 'outputTokens' | 'costUsd'>

/** `audioSeconds` is the length the provider reports. Null when it reports none. */
export type Transcription = Usage & { text: string; audioSeconds: number | null }
export type Cleanup = Usage & { text: string }

export type TranscriptionInput = { audio: Uint8Array; dictionary: readonly string[] }
export type CleanupInput = { rawText: string; prompt: string; dictionary: readonly string[] }

export interface Transcriber {
  transcribe(input: TranscriptionInput): Promise<Transcription>
}

export interface Cleaner {
  clean(input: CleanupInput): Promise<Cleanup>
}

export interface Provider {
  listModels(): Promise<ModelInfo[]>
  /** Asks the provider whether it accepts the key, and throws when it does not. */
  checkKey(): Promise<void>
  transcriber(model: string): Transcriber
  cleaner(model: string): Cleaner
}

/** A provider at its own address. `fetch` reaches it, so a test sends its requests to a local server. */
export type HostedOptions = { apiKey: string; fetch?: typeof fetch }
