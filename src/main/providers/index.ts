import { createGateway } from '@ai-sdk/gateway'
import { createOpenAI } from '@ai-sdk/openai'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { z } from 'zod'
import type { LanguageModel, TranscriptionModel } from 'ai'
import type { ProviderKind } from '@shared/settings'
import type { ModelInfo } from '@shared/providers'

export type ProviderClient = {
  transcriptionModel(id: string): TranscriptionModel
  languageModel(id: string): LanguageModel
  listModels(): Promise<ModelInfo[]>
}

export type ProviderOptions = { apiKey: string; baseUrl: string | null }
export type Providers = Record<ProviderKind, (options: ProviderOptions) => ProviderClient>

const listing = z.object({ data: z.array(z.unknown()) })
const optionalString = z.string().nullish().catch(null)

const rawModel = z.object({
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

function price(value: unknown, multiplier: number): number | null {
  if (
    (typeof value !== 'string' && typeof value !== 'number') ||
    (typeof value === 'string' && value.trim() === '')
  )
    return null

  const amount = Number(value) * multiplier

  return Number.isFinite(amount) && amount >= 0 ? Number(amount.toPrecision(12)) : null
}

function parseModels(value: unknown, gateway: boolean): ModelInfo[] {
  return listing.parse(value).data.flatMap((entry) => {
    const parsed = rawModel.safeParse(entry)

    if (!parsed.success) return []

    const model = parsed.data

    const perMinute = gateway
      ? price(model.pricing.transcription_duration_cost_per_second, 60)
      : null

    const input = gateway ? price(model.pricing.input, 1e6) : null
    const released = model.released == null ? null : new Date(model.released * 1000)

    return [
      {
        id: model.id,
        name: model.name ?? null,
        lab: gateway ? (model.owned_by ?? null) : null,
        description: gateway ? (model.description ?? null) : null,
        contextTokens: gateway ? (model.context_window ?? null) : null,
        releasedAt:
          gateway && released && Number.isFinite(released.getTime())
            ? released.toISOString()
            : null,
        realtime:
          gateway &&
          model.type === 'transcription' &&
          model.tags.includes('websocket-transcription'),
        price: {
          inputPerMillion:
            model.type === 'transcription' && perMinute !== null && input === 0 ? null : input,
          outputPerMillion: gateway ? price(model.pricing.output, 1e6) : null,
          perMinute,
        },
        role:
          gateway && model.type === 'transcription'
            ? 'transcription'
            : gateway && model.type === 'language'
              ? 'cleanup'
              : 'unknown',
      } satisfies ModelInfo,
    ]
  })
}

async function listWithTimeout<T>(
  operation: (fetchModels: typeof fetch) => Promise<T>,
): Promise<T> {
  const signal = AbortSignal.timeout(10_000)
  let status: number | undefined

  try {
    return await operation(async (input, init) => {
      const response = await fetch(input, { ...init, signal })

      status = response.status

      if (!response.ok) {
        await response.body?.cancel()
        throw new Error('Model listing failed')
      }

      return response
    })
  } catch {
    if (signal.aborted) throw new Error('Model listing timed out after 10 seconds')

    throw new Error(`Model listing failed${status === undefined ? '' : ` (HTTP ${status})`}`)
  }
}

export const providers: Providers = {
  'openai-compatible': ({ apiKey, baseUrl }) => {
    const baseURL = (baseUrl ?? 'https://api.openai.com/v1').replace(/\/+$/, '')
    const chat = createOpenAICompatible({ name: 'openai-compatible', apiKey, baseURL })
    const audio = createOpenAI({ apiKey, baseURL })

    return {
      transcriptionModel: (id) => audio.transcription(id),
      languageModel: (id) => chat.languageModel(id),
      async listModels() {
        return listWithTimeout(async (fetchModels) => {
          const response = await fetchModels(`${baseURL}/models`, {
            headers: { Authorization: `Bearer ${apiKey}` },
          })

          return parseModels(await response.json(), false)
        })
      },
    }
  },
  gateway: ({ apiKey, baseUrl }) => {
    const gateway = createGateway({
      apiKey,
      ...(baseUrl ? { baseURL: baseUrl.replace(/\/+$/, '') } : {}),
    })

    return {
      transcriptionModel: (id) => gateway.transcriptionModel(id),
      languageModel: (id) => gateway.languageModel(id),
      async listModels() {
        return listWithTimeout(async (fetchModels) => {
          // The SDK uses /v3/ai; the public catalog lives at /v1/models.
          const url = baseUrl
            ? `${baseUrl.replace(/\/+$/, '')}/models`
            : 'https://ai-gateway.vercel.sh/v1/models'

          const response = await fetchModels(url)

          return parseModels(await response.json(), true)
        })
      },
    }
  },
}
