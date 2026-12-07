import { z } from 'zod'
import { sessionId } from './session'
import { providerKind } from './settings'

const measurement = z.number().nonnegative().nullable()

export const usageRecord = z
  .object({
    id: z.number().int().positive(),
    sessionId: sessionId.nullable(),
    kind: z.enum(['transcription', 'cleanup']),
    createdAt: z.iso.datetime(),
    // A stored row outlives this version's provider list: a newer build or a downgrade can leave
    // one this version does not know. New rows are still limited to known providers.
    provider: z.string().min(1),
    model: z.string(),
    text: z.string(),
    elapsedMs: measurement,
    audioSeconds: measurement,
    inputTokens: measurement,
    outputTokens: measurement,
    costUsd: measurement,
    words: z.number().int().nonnegative().nullable(),
  })
  .strict()

export const newUsageRecord = usageRecord.omit({ id: true }).extend({ provider: providerKind })

export const usageEntry = usageRecord.extend({
  target: z
    .object({
      bundleId: z.string(),
      appName: z.string(),
      project: z.string().nullable(),
    })
    .strict()
    .nullable(),
})

export type UsageRecord = z.infer<typeof usageRecord>
export type NewUsageRecord = z.infer<typeof newUsageRecord>
export type UsageEntry = z.infer<typeof usageEntry>
