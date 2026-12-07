import type { ProviderKind } from '@shared/providers'
import { Gateway } from './gateway'
import { OpenAICompatible } from './openai-compatible'
import { OpenRouter } from './openrouter'
import type { Provider, ProviderOptions } from './provider'

export type Providers = Record<ProviderKind, (options: ProviderOptions) => Provider>

export const providers: Providers = {
  'openai-compatible': (options) => new OpenAICompatible(options),
  gateway: (options) => new Gateway(options),
  openrouter: (options) => new OpenRouter(options),
}
