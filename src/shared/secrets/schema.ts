import { z } from 'zod'
import { keyLimits } from './limits'

export type KeyRef = string & { readonly __brand: 'KeyRef' }

export const keyRef = z.custom<KeyRef>(
  (value): value is KeyRef => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value),
)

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

/** The end of a key, which is all the app shows of it. It is null for a key that cannot be read. */
export const keyEnd = z.string().length(keyLimits.shownEnd).nullable()

export const keyEndOf = (secret: string) => secret.slice(-keyLimits.shownEnd)
