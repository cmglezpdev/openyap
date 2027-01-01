import { createOpenAI } from '@ai-sdk/openai'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { z } from 'zod'
import type { ModelInfo } from '@shared/providers'
import { bearer, createHttp } from '@main/http/http'
import { entries, optionalString } from './catalog'
import { SdkCleaner } from './cleaner'
import { providerTimeouts } from './constants'
import { KeyRefused, named } from './errors'
import type { Provider } from './provider'
import { realtimeOf } from './realtime'
import { openAIVocabulary, SdkTranscriber } from './transcriber'

const catalogModel = z.object({ id: z.string().trim().min(1), name: optionalString })

/** A compatible catalog gives no role, lab or price that OpenYap can trust. */
function parseModels(value: unknown): ModelInfo[] {
  return entries(value, catalogModel).map(
    (model) =>
      ({
        id: model.id,
        name: model.name ?? null,
        lab: null,
        contextTokens: null,
        releasedAt: null,
        realtime: realtimeOf(model.id),
        price: { inputPerMillion: null, outputPerMillion: null, perMinute: null },
        role: 'unknown',
      }) satisfies ModelInfo,
  )
}

/** Any server that answers OpenAI's API, at the address the user gives. */
export class OpenAICompatible implements Provider {
  private readonly chat
  // @ai-sdk/openai-compatible has no transcription model.
  private readonly audio
  private readonly http = createHttp({ timeoutMs: providerTimeouts.requestMs })

  constructor(private readonly options: { apiKey: string; baseUrl: string }) {
    const { apiKey, baseUrl: baseURL } = options

    this.chat = createOpenAICompatible({ name: 'openai-compatible', apiKey, baseURL })
    this.audio = createOpenAI({ apiKey, baseURL })
  }

  transcriber(model: string) {
    return new SdkTranscriber(this.audio.transcription(model), openAIVocabulary(model))
  }

  cleaner(model: string) {
    return new SdkCleaner(this.chat.languageModel(model))
  }

  listModels() {
    const { apiKey, baseUrl } = this.options

    return named('Model listing', async () =>
      parseModels(await this.http.getJson(`${baseUrl}/models`, { headers: bearer(apiKey) })),
    )
  }

  // An OpenAI-compatible server lists its models only for a key it accepts.
  // OpenAI also refuses a restricted key that it accepts but that may not list models, and names the missing scopes.
  async checkKey() {
    await this.listModels().catch((error: unknown) => {
      if (!(error instanceof KeyRefused && /missing scopes/i.test(error.body))) throw error
    })
  }
}
