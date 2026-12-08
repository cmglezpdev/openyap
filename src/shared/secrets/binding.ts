import { z } from 'zod'
import { providerInfo, providerKind } from '@shared/providers'
import type { ProviderSource } from '@shared/providers'

/** A key for a provider with a custom URL works only at the origin it was added for. */
export const keyBinding = z
  .object({ provider: providerKind, origin: z.url().optional() })
  .strict()
  .refine(
    ({ provider, origin }) => (providerInfo[provider].url === 'custom') === (origin !== undefined),
    'A key names an origin only for a provider with a custom URL',
  )

export type KeyBinding = z.infer<typeof keyBinding>

export function bindingFor({ provider, baseUrl }: ProviderSource): KeyBinding {
  const info = providerInfo[provider]

  return info.url === 'custom'
    ? { provider, origin: new URL(baseUrl ?? info.baseUrl).origin }
    : { provider }
}

export function keyMatches(binding: KeyBinding | null, source: ProviderSource): boolean {
  const expected = bindingFor(source)

  return (
    binding !== null && binding.provider === expected.provider && binding.origin === expected.origin
  )
}
