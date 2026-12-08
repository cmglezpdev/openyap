import type { ProviderKind } from '@shared/providers'

/** The providers the key form offers, in its order, with an example name for a key. */
export const offeredProviders: Record<ProviderKind, { keyName: string }> = {
  gateway: { keyName: 'Personal gateway' },
  openrouter: { keyName: 'Personal OpenRouter' },
  'openai-compatible': { keyName: 'Groq' },
}

export const providerOrder = Object.keys(offeredProviders) as [ProviderKind, ...ProviderKind[]]
