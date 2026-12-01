import { z } from 'zod'

export const modelInfo = z
  .object({
    id: z.string().min(1),
    name: z.string().nullable(),
    lab: z.string().nullable(),
    description: z.string().nullable(),
    contextTokens: z.number().positive().nullable(),
    releasedAt: z.iso.datetime().nullable(),
    /** Only a websocket can run it, so OpenYap cannot use it. */
    realtime: z.boolean(),
    /** USD. Null when the provider lists no price. */
    price: z
      .object({
        inputPerMillion: z.number().nonnegative().nullable(),
        outputPerMillion: z.number().nonnegative().nullable(),
        perMinute: z.number().nonnegative().nullable(),
      })
      .strict(),
    role: z.enum(['transcription', 'cleanup', 'unknown']),
  })
  .strict()

export type ModelInfo = z.infer<typeof modelInfo>
