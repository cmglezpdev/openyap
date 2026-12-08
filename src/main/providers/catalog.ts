import { z } from 'zod'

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

export class KeyRefused extends Error {
  constructor(
    status: number,
    readonly body: string,
  ) {
    super(`The provider rejected this API key (HTTP ${status})`)
  }
}

/** A response that was not OK, with the refusal body of a 401 or 403. */
class Failed extends Error {
  constructor(
    readonly status: number,
    readonly refusal: string,
  ) {
    super(`HTTP ${status}`)
  }
}

export async function withTimeout<T>(
  label: string,
  operation: (fetchModels: typeof fetch) => Promise<T>,
): Promise<T> {
  const signal = AbortSignal.timeout(10_000)

  try {
    return await operation(async (input, init) => {
      const response = await fetch(input, { ...init, signal })

      if (response.ok) return response

      const { status } = response

      if (status === 401 || status === 403) throw new Failed(status, await response.text())

      await response.body?.cancel()

      throw new Failed(status, '')
    })
  } catch (error) {
    if (signal.aborted) throw new Error(`${label} timed out after 10 seconds`)
    if (!(error instanceof Failed)) throw new Error(`${label} failed`)
    if (error.status === 401 || error.status === 403)
      throw new KeyRefused(error.status, error.refusal)

    throw new Error(`${label} failed (HTTP ${error.status})`)
  }
}
