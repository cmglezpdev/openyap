import { z } from 'zod'

export const modelInfo = z
  .object({
    id: z.string().min(1),
    name: z.string().nullable(),
    role: z.enum(['transcription', 'cleanup', 'unknown']),
  })
  .strict()

export type ModelInfo = z.infer<typeof modelInfo>
