import { z } from 'zod'
import type { ModelConfig } from './settings'

export const keyBinding = z.discriminatedUnion('provider', [
  z.object({ provider: z.literal('gateway') }).strict(),
  z.object({ provider: z.literal('openai-compatible'), origin: z.url() }).strict(),
])

export type KeyBinding = z.infer<typeof keyBinding>
export type KeySource = Pick<ModelConfig, 'provider' | 'baseUrl'>

export function bindingFor(source: KeySource): KeyBinding {
  return source.provider === 'gateway'
    ? { provider: 'gateway' }
    : {
        provider: 'openai-compatible',
        origin: new URL(source.baseUrl ?? 'https://api.openai.com').origin,
      }
}

export function keyMatches(binding: KeyBinding | null, source: KeySource): boolean {
  const expected = bindingFor(source)

  return (
    binding !== null &&
    binding.provider === expected.provider &&
    (binding.provider === 'gateway' ||
      (expected.provider === 'openai-compatible' && binding.origin === expected.origin))
  )
}
