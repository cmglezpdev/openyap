import { createGateway } from '@ai-sdk/gateway'
import { createOpenAI } from '@ai-sdk/openai'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { z } from 'zod'
import type { LanguageModel, TranscriptionModel } from 'ai'
import type { ProviderKind } from '../../shared/settings'
import type { ModelInfo } from '../../shared/providers'

export type ProviderClient = {
  transcriptionModel(id: string): TranscriptionModel
  languageModel(id: string): LanguageModel
  listModels(): Promise<ModelInfo[]>
}
export type ProviderOptions = { apiKey: string; baseUrl: string | null }
export type Providers = Record<ProviderKind, (options: ProviderOptions) => ProviderClient>
const openAIModels = z.object({ data: z.array(z.object({ id: z.string(), name: z.string().nullish() })) })

export const providers: Providers = {
  'openai-compatible': ({ apiKey, baseUrl }) => {
    const baseURL = (baseUrl ?? 'https://api.openai.com/v1').replace(/\/+$/, '')
    const chat = createOpenAICompatible({ name: 'openai-compatible', apiKey, baseURL })
    const audio = createOpenAI({ apiKey, baseURL })
    return {
      transcriptionModel: id => audio.transcription(id),
      languageModel: id => chat.languageModel(id),
      async listModels() {
        const response = await fetch(`${baseURL}/models`, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(30_000) })
        if (!response.ok) throw new Error(`Model listing failed (${response.status}): ${await response.text()}`)
        return openAIModels.parse(await response.json()).data.map(model => ({ id: model.id, name: model.name ?? null, role: 'unknown' }))
      },
    }
  },
  gateway: ({ apiKey, baseUrl }) => {
    const gateway = createGateway({ apiKey, ...(baseUrl ? { baseURL: baseUrl.replace(/\/+$/, '') } : {}) })
    return {
      transcriptionModel: id => gateway.transcriptionModel(id),
      languageModel: id => gateway.languageModel(id),
      async listModels() {
        const { models } = await gateway.getAvailableModels()
        return models.map(model => ({ id: model.id, name: model.name, role: model.modelType === 'transcription' ? 'transcription' : model.modelType === 'language' ? 'cleanup' : 'unknown' }))
      },
    }
  },
}
