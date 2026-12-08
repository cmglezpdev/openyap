import { createOpenAI } from '@ai-sdk/openai'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { z } from 'zod'
import { providerInfo } from '@shared/providers'
import type { ModelInfo } from '@shared/providers'
import { entries, isoDate, optionalString, price, withTimeout } from './catalog'
import type { ProviderOptions } from './provider'
import { SdkProvider } from './sdk-provider'
import { reportedCost } from './usage'

const catalogModel = z.object({
  id: z.string().trim().min(1),
  name: optionalString,
  description: optionalString,
  created: z.number().nonnegative().max(253402300799).nullish().catch(null),
  context_length: z.number().positive().nullish().catch(null),
  pricing: z
    .object({ prompt: z.unknown(), completion: z.unknown() })
    .catch({ prompt: null, completion: null }),
})

/**
 * The highest prompt price that a speech model can bill per second of audio, $0.60 a minute.
 * The catalog names no unit. The dearest real per-second rate is about $0.016 a minute, and
 * rows such as `0.1` would mean $6 a minute, so a higher price stays unknown.
 */
const maxPerSecond = 0.01

/**
 * OpenRouter prices in USD per token. A speech model with a zero completion price
 * bills its prompt price per second of audio.
 */
function parseModels(value: unknown, role: 'transcription' | 'cleanup'): ModelInfo[] {
  return entries(value, catalogModel).map((model) => {
    const perSecond = role === 'transcription' && price(model.pricing.completion, 1) === 0
    const rate = perSecond ? price(model.pricing.prompt, 1) : null

    return {
      id: model.id,
      name: model.name ?? null,
      lab: model.id.includes('/') ? model.id.slice(0, model.id.indexOf('/')) : null,
      description: model.description ?? null,
      contextTokens: model.context_length ?? null,
      releasedAt: isoDate(model.created),
      realtime: false,
      price: {
        inputPerMillion: perSecond ? null : price(model.pricing.prompt, 1e6),
        outputPerMillion: perSecond ? null : price(model.pricing.completion, 1e6),
        perMinute: rate !== null && rate <= maxPerSecond ? price(model.pricing.prompt, 60) : null,
      },
      role,
    } satisfies ModelInfo
  })
}

const usageCost = z.object({ usage: z.object({ cost: z.number() }) })
const costMetadata = z.object({ openrouter: reportedCost })

export class OpenRouter extends SdkProvider {
  private readonly baseURL: string
  private readonly chat
  // OpenRouter answers OpenAI's transcription request and reports cost in its usage.
  private readonly audio

  constructor(options: ProviderOptions) {
    super(options)

    const { apiKey, baseUrl } = options

    // Settings never hold a URL for OpenRouter. Tests pass one.
    this.baseURL = baseUrl ? baseUrl.replace(/\/+$/, '') : providerInfo.openrouter.baseUrl

    this.chat = createOpenAICompatible({
      name: 'openrouter',
      apiKey,
      baseURL: this.baseURL,
      // The chat response reports the cost of the request in usage.cost.
      metadataExtractor: {
        extractMetadata: async ({ parsedBody }) => {
          const parsed = usageCost.safeParse(parsedBody)

          return parsed.success ? { openrouter: { cost: parsed.data.usage.cost } } : undefined
        },
        // OpenYap never streams a cleanup.
        createStreamExtractor: () => ({ processChunk() {}, buildMetadata: () => undefined }),
      },
    })

    this.audio = createOpenAI({ apiKey, baseURL: this.baseURL })
  }

  protected languageModel(id: string) {
    return this.chat.languageModel(id)
  }

  protected transcriptionModel(id: string) {
    return this.audio.transcription(id)
  }

  // A cleanup carries the cost in its metadata. A transcription reports it in its raw usage.
  protected override cost(metadata: unknown, usage?: unknown) {
    const fromMetadata = costMetadata.safeParse(metadata)
    const fromUsage = reportedCost.safeParse(usage)

    return (
      (fromMetadata.success ? fromMetadata.data.openrouter : null) ??
      (fromUsage.success ? fromUsage.data : null)
    )
  }

  // Both lists are public. The plain one holds only chat models.
  listModels() {
    return withTimeout('Model listing', async (fetchModels) => {
      const [speech, chats] = await Promise.all([
        fetchModels(`${this.baseURL}/models?output_modalities=transcription`),
        fetchModels(`${this.baseURL}/models`),
      ])

      return [
        ...parseModels(await speech.json(), 'transcription'),
        ...parseModels(await chats.json(), 'cleanup'),
      ]
    })
  }

  async checkKey() {
    await withTimeout('Key check', async (fetchModels) => {
      const response = await fetchModels(`${this.baseURL}/key`, {
        headers: { Authorization: `Bearer ${this.options.apiKey}` },
      })

      await response.body?.cancel()
    })
  }
}
