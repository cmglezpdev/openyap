import { z } from 'zod'

const costMetadata = z.object({ gateway: z.object({ cost: z.union([z.number(), z.string()]) }) })

export function readCost(metadata: unknown): number | null {
  const parsed = costMetadata.safeParse(metadata)

  if (!parsed.success) return null

  const value = parsed.data.gateway.cost

  if (typeof value === 'string' && !value.trim()) return null

  const amount = Number(value)

  return Number.isFinite(amount) && amount >= 0 ? amount : null
}

const tokens = z.object({
  input_tokens: z.number().int().nonnegative().optional(),
  output_tokens: z.number().int().nonnegative().optional(),
})

export function readTranscriptionTokens(usage: unknown) {
  const parsed = tokens.safeParse(usage)

  return {
    inputTokens: parsed.success ? (parsed.data.input_tokens ?? null) : null,
    outputTokens: parsed.success ? (parsed.data.output_tokens ?? null) : null,
  }
}
