import { createOpenAI } from '@ai-sdk/openai'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { z } from 'zod'
import { providerInfo } from '@shared/providers'
import type { ModelInfo } from '@shared/providers'
import { entries, KeyRefused, optionalString, withTimeout } from './catalog'
import type { ProviderOptions } from './provider'
import { SdkProvider } from './sdk-provider'

const catalogModel = z.object({ id: z.string().trim().min(1), name: optionalString })

/** A compatible catalog gives no role, lab or price that OpenYap can trust. */
function parseModels(value: unknown): ModelInfo[] {
  return entries(value, catalogModel).map(
    (model) =>
      ({
        id: model.id,
        name: model.name ?? null,
        lab: null,
        description: null,
        contextTokens: null,
        releasedAt: null,
        realtime: false,
        price: { inputPerMillion: null, outputPerMillion: null, perMinute: null },
        role: 'unknown',
      }) satisfies ModelInfo,
  )
}

export class OpenAICompatible extends SdkProvider {
  private readonly baseURL: string
  private readonly chat
  // @ai-sdk/openai-compatible has no transcription model.
  private readonly audio

  constructor(options: ProviderOptions) {
    super(options)

    const { apiKey, baseUrl } = options

    this.baseURL = (baseUrl ?? providerInfo['openai-compatible'].baseUrl).replace(/\/+$/, '')
    this.chat = createOpenAICompatible({ name: 'openai-compatible', apiKey, baseURL: this.baseURL })
    this.audio = createOpenAI({ apiKey, baseURL: this.baseURL })
  }

  protected languageModel(id: string) {
    return this.chat.languageModel(id)
  }

  protected transcriptionModel(id: string) {
    return this.audio.transcription(id)
  }

  listModels() {
    return withTimeout('Model listing', async (fetchModels) => {
      const response = await fetchModels(`${this.baseURL}/models`, {
        headers: { Authorization: `Bearer ${this.options.apiKey}` },
      })

      return parseModels(await response.json())
    })
  }

  // An OpenAI-compatible server lists its models only for a key it accepts.
  // OpenAI also refuses a restricted key that it accepts but that may not list models, and names the missing scopes.
  async checkKey() {
    await this.listModels().catch((error: unknown) => {
      if (!(error instanceof KeyRefused && /missing scopes/i.test(error.body))) throw error
    })
  }
}
