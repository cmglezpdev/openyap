import { providerNames } from '@shared/settings'
import type { ProviderKind } from '@shared/settings'
import { logoPaths } from './logo-paths'

const names: Record<string, string> = {
  openai: 'OpenAI',
  google: 'Google',
  anthropic: 'Anthropic',
  meta: 'Meta',
  mistral: 'Mistral',
  deepseek: 'DeepSeek',
  xai: 'xAI',
  alibaba: 'Alibaba',
  groq: 'Groq',
  elevenlabs: 'ElevenLabs',
  deepgram: 'Deepgram',
  assemblyai: 'AssemblyAI',
  cohere: 'Cohere',
  minimax: 'MiniMax',
  moonshot: 'Moonshot AI',
  zai: 'Z.ai',
  amazon: 'Amazon',
  nvidia: 'NVIDIA',
  microsoft: 'Microsoft',
  fishaudio: 'Fish Audio',
  tencent: 'Tencent',
  bytedance: 'ByteDance',
  xiaomi: 'Xiaomi',
  stepfun: 'StepFun',
  liquid: 'Liquid AI',
  inception: 'Inception',
  perplexity: 'Perplexity',
  vercel: 'Vercel',
  fireworks: 'Fireworks',
  openrouter: 'OpenRouter',
  huggingface: 'Hugging Face',
  generic: 'Other',
}

const aliases: Record<string, string> = {
  spacexai: 'xai',
  grok: 'xai',
  moonshotai: 'moonshot',
  'fish-audio': 'fishaudio',
  qwen: 'alibaba',
  'meta-llama': 'meta',
  mistralai: 'mistral',
  'deepseek-ai': 'deepseek',
  zhipu: 'zai',
  aws: 'amazon',
  'openai-compatible': 'generic',
  gateway: 'vercel',
}

// Providers other than the gateway list bare ids, such as whisper-1.
const families: [RegExp, string][] = [
  [/whisper|gpt|^o\d/, 'openai'],
  [/llama/, 'meta'],
  [/qwen/, 'alibaba'],
  [/kimi/, 'moonshot'],
  [/gemma|gemini/, 'google'],
  [/mistral|voxtral|mixtral/, 'mistral'],
  [/claude/, 'anthropic'],
  [/deepseek/, 'deepseek'],
]

const own = (record: object, key: string) => Object.hasOwn(record, key)

/** The id of the mark that a lab or provider id uses. */
export function logoId(id: string): string {
  const key = id.toLowerCase()

  return own(aliases, key) ? (aliases[key] ?? key) : key
}

export const hasLogo = (id: string): boolean => own(logoPaths, logoId(id))

export type Lab = { id: string; name: string }

/** The lab that made a model. Pass the lab that the provider gave, when it gave one. */
export function labOf(modelId: string, lab?: string | null): Lab {
  const model = modelId.toLowerCase()
  const prefix = model.includes('/') ? model.slice(0, model.indexOf('/')) : ''

  const id = logoId(
    lab ||
      (prefix && hasLogo(prefix)
        ? prefix
        : (families.find(([test]) => test.test(model))?.[1] ?? (prefix || 'generic'))),
  )

  return { id, name: (own(names, id) && names[id]) || lab || prefix }
}

/** The service that a key belongs to, as its mark and a short name. */
export function providerOf(source: { provider: ProviderKind; baseUrl: string | null }): Lab {
  if (source.provider !== 'openai-compatible')
    return { id: logoId(source.provider), name: providerNames[source.provider] }

  const host = URL.parse(source.baseUrl ?? 'https://api.openai.com/v1')?.host ?? ''

  const id = host.endsWith('openai.com')
    ? 'openai'
    : (['groq', 'openrouter', 'fireworks', 'mistral', 'deepgram'].find((name) =>
        host.includes(name),
      ) ?? 'generic')

  return { id, name: host }
}
