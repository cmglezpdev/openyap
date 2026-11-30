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

const openAIModels = z.object({
  data: z.array(z.object({ id: z.string(), name: z.string().nullish() })),
})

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

          return openAIModels
            .parse(await response.json())
            .data.map((model) => ({ id: model.id, name: model.name ?? null, role: 'unknown' }))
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
          const listing = createGateway({
            apiKey,
            ...(baseUrl ? { baseURL: baseUrl.replace(/\/+$/, '') } : {}),
            fetch: fetchModels,
          })

          const { models } = await listing.getAvailableModels()

          return models.map((model) => ({
            id: model.id,
            name: model.name,
            role:
              model.modelType === 'transcription'
                ? 'transcription'
                : model.modelType === 'language'
                  ? 'cleanup'
                  : 'unknown',
          }))
        })
      },
    }
  },
}
