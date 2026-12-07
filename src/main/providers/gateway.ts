import { createGateway } from '@ai-sdk/gateway'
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
  owned_by: optionalString,
  description: optionalString,
  type: optionalString,
  context_window: z.number().positive().nullish().catch(null),
  released: z.number().nonnegative().max(253402300799).nullish().catch(null),
  tags: z.array(z.string()).catch([]),
  pricing: z
    .object({
      input: z.unknown(),
      output: z.unknown(),
      transcription_duration_cost_per_second: z.unknown(),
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
      description: model.description ?? null,
      contextTokens: model.context_window ?? null,
      releasedAt: isoDate(model.released),
      realtime: model.type === 'transcription' && model.tags.includes('websocket-transcription'),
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

const costMetadata = z.object({ gateway: reportedCost })

export class Gateway extends SdkProvider {
  private readonly sdk
  // The SDK uses /v3/ai. The catalog and the credits live at /v1.
  private readonly v1: string

  constructor(options: ProviderOptions) {
    super(options)

    const { apiKey, baseUrl } = options

    this.sdk = createGateway({
      apiKey,
      ...(baseUrl ? { baseURL: baseUrl.replace(/\/+$/, '') } : {}),
    })

    this.v1 = baseUrl ? baseUrl.replace(/\/+$/, '') : providerInfo.gateway.baseUrl
  }

  protected languageModel(id: string) {
    return this.sdk.languageModel(id)
  }

  protected transcriptionModel(id: string) {
    return this.sdk.transcriptionModel(id)
  }

  protected override cost(metadata: unknown) {
    const parsed = costMetadata.safeParse(metadata)

    return parsed.success ? parsed.data.gateway : null
  }

  listModels() {
    return withTimeout('Model listing', async (fetchModels) => {
      const response = await fetchModels(`${this.v1}/models`)

      return parseModels(await response.json())
    })
  }

  // The catalog is public, so it lists models for any key. The credits need a key the gateway accepts.
  async checkKey() {
    await withTimeout('Key check', async (fetchModels) => {
      const response = await fetchModels(`${this.v1}/credits`, {
        headers: { Authorization: `Bearer ${this.options.apiKey}` },
      })

      await response.body?.cancel()
    })
  }
}
