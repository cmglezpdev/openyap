import { z } from 'zod'
import { keyRef } from './secrets/schema'
import { baseUrl, providerKind, urlFits, urlMessage } from './providers'

export const modelRole = z.enum(['transcription', 'cleanup'])
export type ModelRole = z.infer<typeof modelRole>

/** The model saved for a role, with the provider and the key that reach it. */
export const modelConfig = z
  .object({ provider: providerKind, baseUrl, keyRef, model: z.string().trim().min(1) })
  .strict()
  .refine(urlFits, urlMessage)

export type ModelConfig = z.infer<typeof modelConfig>
