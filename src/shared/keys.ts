import { z } from 'zod'

export type KeyRef = string & { readonly __brand: 'KeyRef' }

export const keyRef = z.custom<KeyRef>(
  (value): value is KeyRef => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value),
)

export const keyLimits = { nameLength: 60, secretMin: 5, secretMax: 8192 } as const

export const keyName = z
  .string()
  .trim()
  .min(1, 'Enter a name')
  .max(keyLimits.nameLength, `Keep the name to ${keyLimits.nameLength} characters or fewer`)

export const keySecret = z
  .string()
  .trim()
  .min(keyLimits.secretMin, `Enter at least ${keyLimits.secretMin} characters`)
  .max(keyLimits.secretMax)
