import { z } from 'zod'

const priced = z.object({ cost: z.union([z.number(), z.string()]) })
const costMetadata = z.union([z.object({ gateway: priced }), z.object({ openrouter: priced })])

function usd(value: number | string): number | null {
  if (typeof value === 'string' && !value.trim()) return null

  const amount = Number(value)

  return Number.isFinite(amount) && amount >= 0 ? amount : null
}

/** The cost that the gateway or OpenRouter reports in provider metadata. */
export function readCost(metadata: unknown): number | null {
  const parsed = costMetadata.safeParse(metadata)

  if (!parsed.success) return null

  return usd('gateway' in parsed.data ? parsed.data.gateway.cost : parsed.data.openrouter.cost)
}

const tokens = z.object({
  input_tokens: z.number().int().nonnegative().optional(),
  output_tokens: z.number().int().nonnegative().optional(),
})

/** The tokens and the cost in the usage of a transcription response. OpenRouter reports its cost there. */
export function readTranscriptionUsage(usage: unknown) {
  const parsed = tokens.safeParse(usage)
  const cost = priced.safeParse(usage)

  return {
    inputTokens: parsed.success ? (parsed.data.input_tokens ?? null) : null,
    outputTokens: parsed.success ? (parsed.data.output_tokens ?? null) : null,
    costUsd: cost.success ? usd(cost.data.cost) : null,
  }
}
