import { providerInfo } from '@shared/providers'
import type { ProviderKind } from '@shared/providers'
import { Gateway } from './gateway'
import { OpenAICompatible } from './openai-compatible'
import { OpenRouter } from './openrouter'
import type { HostedOptions, Provider } from './provider'

/** What the app knows about a provider it reaches. `baseUrl` is null for a provider at its own address. */
export type Connection = HostedOptions & { baseUrl: string | null }

export type Providers = Record<ProviderKind, (connection: Connection) => Provider>

export const providers: Providers = {
  gateway: ({ apiKey, fetch }) => new Gateway({ apiKey, fetch }),
  openrouter: ({ apiKey, fetch }) => new OpenRouter({ apiKey, fetch }),
  // Keys from before the URL was required have none for OpenAI.
  'openai-compatible': ({ apiKey, baseUrl }) =>
    new OpenAICompatible({
      apiKey,
      baseUrl: baseUrl ?? providerInfo['openai-compatible'].baseUrl,
    }),
}
