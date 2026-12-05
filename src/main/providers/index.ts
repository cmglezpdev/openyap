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
  /** Asks the provider whether it accepts the key, and throws when it does not. */
  checkKey(): Promise<void>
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

class KeyRefused extends Error {
  constructor(
    status: number,
    readonly body: string,
  ) {
    super(`The provider rejected this API key (HTTP ${status})`)
  }
}

async function withTimeout<T>(
  label: string,
  operation: (fetchModels: typeof fetch) => Promise<T>,
): Promise<T> {
  const signal = AbortSignal.timeout(10_000)
  let status: number | undefined
  let refusal = ''

  try {
    return await operation(async (input, init) => {
      const response = await fetch(input, { ...init, signal })

      status = response.status

      if (!response.ok) {
        if (status === 401 || status === 403) refusal = await response.text()
        else await response.body?.cancel()

        throw new Error(`${label} failed`)
      }

      return response
    })
  } catch {
    if (signal.aborted) throw new Error(`${label} timed out after 10 seconds`)
    if (status === 401 || status === 403) throw new KeyRefused(status, refusal)

    throw new Error(`${label} failed${status === undefined ? '' : ` (HTTP ${status})`}`)
  }
}

export const providers: Providers = {
  'openai-compatible': ({ apiKey, baseUrl }) => {
    const baseURL = (baseUrl ?? 'https://api.openai.com/v1').replace(/\/+$/, '')
    const chat = createOpenAICompatible({ name: 'openai-compatible', apiKey, baseURL })
    // @ai-sdk/openai-compatible has no transcription model.
    const audio = createOpenAI({ apiKey, baseURL })

    const listModels = () =>
      withTimeout('Model listing', async (fetchModels) => {
        const response = await fetchModels(`${baseURL}/models`, {
          headers: { Authorization: `Bearer ${apiKey}` },
        })

        return parseModels(await response.json(), false)
      })

    return {
      transcriptionModel: (id) => audio.transcription(id),
      languageModel: (id) => chat.languageModel(id),
      listModels,
      // An OpenAI-compatible server lists its models only for a key it accepts.
      // OpenAI also refuses a restricted key that it accepts but that may not list models, and names the missing scopes.
      async checkKey() {
        await listModels().catch((error: unknown) => {
          if (!(error instanceof KeyRefused && /missing scopes/i.test(error.body))) throw error
        })
      },
    }
  },
  gateway: ({ apiKey, baseUrl }) => {
    const gateway = createGateway({
      apiKey,
      ...(baseUrl ? { baseURL: baseUrl.replace(/\/+$/, '') } : {}),
    })

    // The SDK uses /v3/ai. The catalog and the credits live at /v1.
    const v1 = baseUrl ? baseUrl.replace(/\/+$/, '') : 'https://ai-gateway.vercel.sh/v1'

    return {
      transcriptionModel: (id) => gateway.transcriptionModel(id),
      languageModel: (id) => gateway.languageModel(id),
      async listModels() {
        return withTimeout('Model listing', async (fetchModels) => {
          const response = await fetchModels(`${v1}/models`)

          return parseModels(await response.json(), true)
        })
      },
      // The catalog is public, so it lists models for any key. The credits need a key the gateway accepts.
      async checkKey() {
        await withTimeout('Key check', async (fetchModels) => {
          const response = await fetchModels(`${v1}/credits`, {
            headers: { Authorization: `Bearer ${apiKey}` },
          })

          await response.body?.cancel()
        })
      },
    }
  },
}
