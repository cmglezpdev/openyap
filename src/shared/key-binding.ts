import { z } from 'zod'
import { providerInfo, providerKind } from './providers'
import type { ProviderSource } from './providers'

/** A key for a provider with a custom URL works only at the origin it was added for. */
export const keyBinding = z
  .object({ provider: providerKind, origin: z.url().optional() })
  .strict()
  .refine(
    ({ provider, origin }) => (providerInfo[provider].url === 'custom') === (origin !== undefined),
    'A key names an origin only for a provider with a custom URL',
  )

export type KeyBinding = z.infer<typeof keyBinding>
export type KeySource = ProviderSource

export function bindingFor({ provider, baseUrl }: KeySource): KeyBinding {
  const info = providerInfo[provider]

  return info.url === 'custom'
    ? { provider, origin: new URL(baseUrl ?? info.baseUrl).origin }
    : { provider }
}

export function keyMatches(binding: KeyBinding | null, source: KeySource): boolean {
  const expected = bindingFor(source)

  return (
    binding !== null && binding.provider === expected.provider && binding.origin === expected.origin
  )
}
