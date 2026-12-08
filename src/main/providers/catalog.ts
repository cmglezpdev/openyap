import { z } from 'zod'

// A model listing comes from the provider, so each field is read leniently: a bad one becomes null.

const listing = z.object({ data: z.array(z.unknown()) })

export const optionalString = z.string().nullish().catch(null)

export function price(value: unknown, multiplier: number): number | null {
  if (
    (typeof value !== 'string' && typeof value !== 'number') ||
    (typeof value === 'string' && value.trim() === '')
  )
    return null

  const amount = Number(value) * multiplier

  return Number.isFinite(amount) && amount >= 0 ? Number(amount.toPrecision(12)) : null
}

/** The entries of a listing that parse, without the ones that do not. */
export function entries<T>(value: unknown, schema: z.ZodType<T>): T[] {
  return listing.parse(value).data.flatMap((entry) => {
    const parsed = schema.safeParse(entry)

    return parsed.success ? [parsed.data] : []
  })
}

export function isoDate(seconds: number | null | undefined): string | null {
  const date = seconds == null ? null : new Date(seconds * 1000)

  return date && Number.isFinite(date.getTime()) ? date.toISOString() : null
}
