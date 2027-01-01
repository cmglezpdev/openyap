import { createGateway } from '@ai-sdk/gateway'
import { z } from 'zod'
import { providerInfo } from '@shared/providers'
import type { ModelInfo } from '@shared/providers'
import { bearer, createHttp } from '@main/http/http'
import { entries, isoDate, optionalString, price } from './catalog'
import { SdkCleaner } from './cleaner'
import { providerLimits, providerTimeouts } from './constants'
import { named } from './errors'
import type { HostedOptions, Provider } from './provider'
import { realtimeOf } from './realtime'
import { openAIVocabulary, SdkTranscriber } from './transcriber'
import { reportedCost } from './usage'

const catalogModel = z.object({
  id: z.string().trim().min(1),
  name: optionalString,
  owned_by: optionalString,
  type: optionalString,
  context_window: z.number().positive().nullish().catch(null),
  released: z.number().nonnegative().max(providerLimits.lastDateSeconds).nullish().catch(null),
  tags: z.array(z.string()).catch([]),
  pricing: z
    .object({
      input: z.unknown().optional(),
      output: z.unknown().optional(),
      transcription_duration_cost_per_second: z.unknown().optional(),
    })
    .catch({ input: null, output: null, transcription_duration_cost_per_second: null }),
})

function parseModels(value: unknown): ModelInfo[] {
  return entries(value, catalogModel).map((model) => {
    const perMinute = price(model.pricing.transcription_duration_cost_per_second, 60)
    const input = price(model.pricing.input, 1e6)

    return {
      id: model.id,
      name: model.name ?? null,
      lab: model.owned_by ?? null,
      contextTokens: model.context_window ?? null,
      releasedAt: isoDate(model.released),
      realtime: realtimeOf(model.id, model.tags.includes('websocket-transcription')),
      price: {
        inputPerMillion:
          model.type === 'transcription' && perMinute !== null && input === 0 ? null : input,
        outputPerMillion: price(model.pricing.output, 1e6),
        perMinute,
      },
      role:
        model.type === 'transcription'
          ? 'transcription'
          : model.type === 'language'
            ? 'cleanup'
            : 'unknown',
    } satisfies ModelInfo
  })
}

const providerAttempt = z.object({ credentialType: z.unknown(), success: z.unknown() })

const costMetadata = z.object({
  gateway: z.object({
    cost: z.unknown().optional(),
    marketCost: z.unknown().optional(),
    routing: z
      .object({ modelAttempts: z.array(z.object({ providerAttempts: z.array(providerAttempt) })) })
      .optional()
      .catch(undefined),
  }),
})

/**
 * The gateway reports the cost of a transcription and of a cleanup in its provider metadata.
 * It charges nothing for a request on the user's own provider key (BYOK): the provider bills the market cost to that key.
 */
function cost(metadata: unknown): number | null {
  const parsed = costMetadata.safeParse(metadata)

  if (!parsed.success) return null

  const { cost, marketCost, routing } = parsed.data.gateway

  const byok = routing?.modelAttempts.some(({ providerAttempts }) =>
    providerAttempts.some(
      (attempt) => attempt.success === true && attempt.credentialType === 'byok',
    ),
  )

  const reported = reportedCost.safeParse({ cost: byok ? marketCost : cost })

  return reported.success ? reported.data : null
}

// The other labs refuse or ignore the words: docs/adr/0001-dictionary-words-in-transcription.md
function vocabulary(model: string) {
  if (model.startsWith('openai/')) return openAIVocabulary(model.slice('openai/'.length))
  if (model.startsWith('google/')) return 'customVocabulary'
  if (model.startsWith('mistral/')) return 'contextBias'

  return 'none'
}

// The catalog and the credits live here. The SDK sends its requests to an address of its own.
const api = providerInfo.gateway.baseUrl

export class Gateway implements Provider {
  private readonly sdk
  private readonly http
  private readonly apiKey

  constructor({ apiKey, fetch }: HostedOptions) {
    this.apiKey = apiKey
    this.sdk = createGateway({ apiKey, fetch })
    this.http = createHttp({ timeoutMs: providerTimeouts.requestMs, fetch })
  }

  transcriber(model: string) {
    return new SdkTranscriber(
      this.sdk.transcriptionModel(model),
      vocabulary(model),
      ({ metadata }) => cost(metadata),
    )
  }

  cleaner(model: string) {
    return new SdkCleaner(this.sdk.languageModel(model), cost)
  }

  listModels() {
    return named('Model listing', async () => parseModels(await this.http.getJson(`${api}/models`)))
  }

  // The catalog is public, so it lists models for any key. The credits need a key the gateway accepts.
  checkKey() {
    return named('Key check', () =>
      this.http.get(`${api}/credits`, { headers: bearer(this.apiKey) }),
    )
  }
}
