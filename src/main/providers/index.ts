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

/** The entries of a listing that parse, without the ones that do not. */
function entries<T>(value: unknown, schema: z.ZodType<T>): T[] {
  return listing.parse(value).data.flatMap((entry) => {
    const parsed = schema.safeParse(entry)

    return parsed.success ? [parsed.data] : []
  })
}

function isoDate(seconds: number | null | undefined): string | null {
  const date = seconds == null ? null : new Date(seconds * 1000)

  return date && Number.isFinite(date.getTime()) ? date.toISOString() : null
}

function parseModels(value: unknown, gateway: boolean): ModelInfo[] {
  return entries(value, rawModel).map((model) => {
    const perMinute = gateway
      ? price(model.pricing.transcription_duration_cost_per_second, 60)
      : null

    const input = gateway ? price(model.pricing.input, 1e6) : null

    return {
      id: model.id,
      name: model.name ?? null,
      lab: gateway ? (model.owned_by ?? null) : null,
      description: gateway ? (model.description ?? null) : null,
      contextTokens: gateway ? (model.context_window ?? null) : null,
      releasedAt: gateway ? isoDate(model.released) : null,
      realtime:
        gateway && model.type === 'transcription' && model.tags.includes('websocket-transcription'),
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
    } satisfies ModelInfo
  })
}

const openRouterModel = z.object({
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
 * OpenRouter prices in USD per token. A speech model with no completion price
 * bills its prompt price per second of audio.
 */
function parseOpenRouter(value: unknown, role: 'transcription' | 'cleanup'): ModelInfo[] {
  return entries(value, openRouterModel).map((model) => {
    const perSecond = role === 'transcription' && price(model.pricing.completion, 1) === 0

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
        perMinute: perSecond ? price(model.pricing.prompt, 60) : null,
      },
      role,
    } satisfies ModelInfo
  })
}

const openRouterUsage = z.object({ usage: z.object({ cost: z.number() }) })

const openRouterCost = (body: unknown) => {
  const parsed = openRouterUsage.safeParse(body)

  return parsed.success ? { openrouter: { cost: parsed.data.usage.cost } } : undefined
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
  openrouter: ({ apiKey, baseUrl }) => {
    // Settings never hold a URL for OpenRouter. Tests pass one.
    const baseURL = baseUrl ? baseUrl.replace(/\/+$/, '') : 'https://openrouter.ai/api/v1'

    const chat = createOpenAICompatible({
      name: 'openrouter',
      apiKey,
      baseURL,
      // The chat response reports the cost of the request in usage.cost.
      metadataExtractor: {
        extractMetadata: async ({ parsedBody }) => openRouterCost(parsedBody),
        // OpenYap never streams a cleanup.
        createStreamExtractor: () => ({ processChunk() {}, buildMetadata: () => undefined }),
      },
    })

    // OpenRouter answers OpenAI's transcription request and reports cost in its usage.
    const audio = createOpenAI({ apiKey, baseURL })

    return {
      transcriptionModel: (id) => audio.transcription(id),
      languageModel: (id) => chat.languageModel(id),
      // Both lists are public. The plain one holds only chat models.
      async listModels() {
        return withTimeout('Model listing', async (fetchModels) => {
          const [speech, chats] = await Promise.all([
            fetchModels(`${baseURL}/models?output_modalities=transcription`),
            fetchModels(`${baseURL}/models`),
          ])

          return [
            ...parseOpenRouter(await speech.json(), 'transcription'),
            ...parseOpenRouter(await chats.json(), 'cleanup'),
          ]
        })
      },
      async checkKey() {
        await withTimeout('Key check', async (fetchModels) => {
          const response = await fetchModels(`${baseURL}/key`, {
            headers: { Authorization: `Bearer ${apiKey}` },
          })

          await response.body?.cancel()
        })
      },
    }
  },
}
