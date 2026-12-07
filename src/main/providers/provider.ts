import type { ModelInfo } from '@shared/providers'
import type { UsageRecord } from '@shared/usage'

export type ProviderOptions = { apiKey: string; baseUrl: string | null }

export type OperationResult = Pick<
  UsageRecord,
  'audioSeconds' | 'inputTokens' | 'outputTokens' | 'costUsd'
> & { text: string }

export type CleanupInput = { rawText: string; prompt: string; dictionary: readonly string[] }

export interface Provider {
  listModels(): Promise<ModelInfo[]>
  /** Asks the provider whether it accepts the key, and throws when it does not. */
  checkKey(): Promise<void>
  transcribe(model: string, audio: Uint8Array): Promise<OperationResult>
  clean(model: string, input: CleanupInput): Promise<OperationResult>
}
