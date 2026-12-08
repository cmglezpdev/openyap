import { z } from 'zod'

type ProviderInfo = {
  name: string
  /** The id of its mark in the logo set. */
  logo: string
  /** An example name for a key, which the key form shows in the empty field. */
  keyName: string
  /** `custom` takes a base URL from the user, and its keys are bound to that origin. */
  url: 'fixed' | 'custom'
  /** The URL a provider uses when the settings hold none. */
  baseUrl: string
  /** A public catalog lists models without a key. */
  publicCatalog: boolean
  /** Whether the catalog gives each model's role and prices. */
  details: boolean
}

/**
 * Everything OpenYap needs to know about a provider outside its adapter.
 * The key form offers the providers in this order.
 */
export const providerInfo = {
  gateway: {
    name: 'Vercel AI Gateway',
    logo: 'vercel',
    keyName: 'Personal gateway',
    url: 'fixed',
    baseUrl: 'https://ai-gateway.vercel.sh/v1',
    publicCatalog: true,
    details: true,
  },
  openrouter: {
    name: 'OpenRouter',
    logo: 'openrouter',
    keyName: 'Personal OpenRouter',
    url: 'fixed',
    baseUrl: 'https://openrouter.ai/api/v1',
    publicCatalog: true,
    details: true,
  },
  'openai-compatible': {
    name: 'OpenAI-compatible',
    logo: 'generic',
    keyName: 'Groq',
    url: 'custom',
    baseUrl: 'https://api.openai.com/v1',
    publicCatalog: false,
    details: false,
  },
} as const satisfies Record<string, ProviderInfo>

export type ProviderKind = keyof typeof providerInfo

export const providerKinds = Object.keys(providerInfo) as [ProviderKind, ...ProviderKind[]]

export const providerKind = z.enum(providerKinds)

export type ProviderSource = { provider: ProviderKind; baseUrl: string | null }

/** How the message of a refused key starts. The key form reads it to tell a refusal from another failure. */
export const keyRefusedMessage = 'The provider rejected this API key'

export const baseUrlMessage =
  'Enter a full URL starting with https:// (http:// is allowed for localhost). Do not include credentials, a query string, or a fragment.'

export const baseUrl = z
  .string()
  .trim()
  .transform((value) => value.replace(/\/+$/, ''))
  .refine((value) => {
    const url = URL.parse(value)

    return (
      /^https?:\/\//i.test(value) &&
      url !== null &&
      (url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) &&
      !url.username &&
      !url.password &&
      !value.includes('?') &&
      !value.includes('#')
    )
  }, baseUrlMessage)
  .nullable()

export const urlMessage = 'This provider does not take a base URL'

/** A provider with a fixed URL takes none from the settings. */
export const urlFits = ({ provider, baseUrl }: ProviderSource): boolean =>
  providerInfo[provider].url === 'custom' || baseUrl === null

export const modelInfo = z
  .object({
    id: z.string().min(1),
    name: z.string().nullable(),
    lab: z.string().nullable(),
    description: z.string().nullable(),
    contextTokens: z.number().positive().nullable(),
    releasedAt: z.iso.datetime().nullable(),
    /** Only a websocket can run it, so OpenYap cannot use it. */
    realtime: z.boolean(),
    /** USD. Null when the provider lists no price. */
    price: z
      .object({
        inputPerMillion: z.number().nonnegative().nullable(),
        outputPerMillion: z.number().nonnegative().nullable(),
        perMinute: z.number().nonnegative().nullable(),
      })
      .strict(),
    role: z.enum(['transcription', 'cleanup', 'unknown']),
  })
  .strict()

export type ModelInfo = z.infer<typeof modelInfo>
