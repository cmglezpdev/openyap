import { generateText } from 'ai'
import type { LanguageModel } from 'ai'
import { cleanupRequest } from '@shared/cleanup/prompt'
import { providerTimeouts } from './constants'
import type { Cleaner, Cleanup, CleanupInput } from './provider'

/** A cleanup model that the AI SDK reaches. `cost` reads the USD cost from the provider metadata of the response. */
export class SdkCleaner implements Cleaner {
  constructor(
    private readonly model: LanguageModel,
    private readonly cost: (metadata: unknown) => number | null = () => null,
  ) {}

  async clean(input: CleanupInput): Promise<Cleanup> {
    const { instructions, transcript } = cleanupRequest(input)

    const result = await generateText({
      model: this.model,
      instructions,
      prompt: transcript,
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(providerTimeouts.operationMs),
    })

    return {
      text: result.text,
      inputTokens: result.usage.inputTokens ?? null,
      outputTokens: result.usage.outputTokens ?? null,
      costUsd: this.cost(result.finalStep.providerMetadata),
    }
  }
}
