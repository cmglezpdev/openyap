import { createOpenAI } from '@ai-sdk/openai'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { z } from 'zod'
import { providerInfo } from '@shared/providers'
import type { ModelInfo } from '@shared/providers'
import { bearer, createHttp } from '@main/http/http'
import { entries, isoDate, optionalString, price } from './catalog'
import { SdkCleaner } from './cleaner'
import { providerLimits, providerTimeouts } from './constants'
import { named } from './errors'
import type { HostedOptions, Provider } from './provider'
import { SdkTranscriber } from './transcriber'
import { reportedCost } from './usage'

const catalogModel = z.object({
  id: z.string().trim().min(1),
  name: optionalString,
  description: optionalString,
  created: z.number().nonnegative().max(providerLimits.lastDateSeconds).nullish().catch(null),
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

const baseURL = providerInfo.openrouter.baseUrl

export class OpenRouter implements Provider {
  private readonly chat
  // OpenRouter answers OpenAI's transcription request, and @ai-sdk/openai-compatible has no transcription model.
  private readonly audio
  private readonly http
  private readonly apiKey

  constructor({ apiKey, fetch }: HostedOptions) {
    this.apiKey = apiKey

    this.chat = createOpenAICompatible({
      name: 'openrouter',
      apiKey,
      baseURL,
      fetch,
      // The chat response reports the cost of the request in usage.cost. The SDK keeps only what this copies.
      metadataExtractor: {
        extractMetadata: async ({ parsedBody }) => {
          const parsed = usageCost.safeParse(parsedBody)

          return parsed.success ? { openrouter: { cost: parsed.data.usage.cost } } : undefined
        },
        // OpenYap never streams a cleanup.
        createStreamExtractor: () => ({ processChunk() {}, buildMetadata: () => undefined }),
      },
    })

    this.audio = createOpenAI({ apiKey, baseURL, fetch })
    this.http = createHttp({ timeoutMs: providerTimeouts.requestMs, fetch })
  }

  // A transcription reports its cost in its usage.
  transcriber(model: string) {
    return new SdkTranscriber(this.audio.transcription(model), ({ usage }) => {
      const parsed = reportedCost.safeParse(usage)

      return parsed.success ? parsed.data : null
    })
  }

  cleaner(model: string) {
    return new SdkCleaner(this.chat.languageModel(model), (metadata) => {
      const parsed = costMetadata.safeParse(metadata)

      return parsed.success ? parsed.data.openrouter : null
    })
  }

  // Both lists are public. The plain one holds only chat models.
  listModels() {
    return named('Model listing', async () => {
      const [speech, chats] = await Promise.all([
        this.http.getJson(`${baseURL}/models?output_modalities=transcription`),
        this.http.getJson(`${baseURL}/models`),
      ])

      return [...parseModels(speech, 'transcription'), ...parseModels(chats, 'cleanup')]
    })
  }

  checkKey() {
    return named('Key check', () =>
      this.http.get(`${baseURL}/key`, { headers: bearer(this.apiKey) }),
    )
  }
}
