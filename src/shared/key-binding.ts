import { z } from 'zod'
import { hostedProvider, isHosted } from './settings'
import type { ModelConfig } from './settings'

export const keyBinding = z.discriminatedUnion('provider', [
  z.object({ provider: hostedProvider }).strict(),
  z.object({ provider: z.literal('openai-compatible'), origin: z.url() }).strict(),
])

export type KeyBinding = z.infer<typeof keyBinding>
export type KeySource = Pick<ModelConfig, 'provider' | 'baseUrl'>

export function bindingFor(source: KeySource): KeyBinding {
  return isHosted(source.provider)
    ? { provider: source.provider }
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
    (isHosted(binding.provider) ||
      (binding.provider === 'openai-compatible' &&
        expected.provider === 'openai-compatible' &&
        binding.origin === expected.origin))
  )
}
