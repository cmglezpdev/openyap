import { z } from 'zod'

/** A cost in USD that a provider reports as a number or a numeric string. Null when it is not one. */
export const reportedCost = z
  .object({ cost: z.union([z.number(), z.string()]) })
  .transform(({ cost }) => {
    if (typeof cost === 'string' && !cost.trim()) return null

    const amount = Number(cost)

    return Number.isFinite(amount) && amount >= 0 ? amount : null
  })

const tokens = z.object({
  input_tokens: z.number().int().nonnegative().optional(),
  output_tokens: z.number().int().nonnegative().optional(),
})

/** The tokens and the cost in the usage of a transcription response. OpenRouter reports its cost there. */
export function readTranscriptionUsage(usage: unknown) {
  const parsed = tokens.safeParse(usage)
  const cost = reportedCost.safeParse(usage)

  return {
    inputTokens: parsed.success ? (parsed.data.input_tokens ?? null) : null,
    outputTokens: parsed.success ? (parsed.data.output_tokens ?? null) : null,
    costUsd: cost.success ? cost.data : null,
  }
}
