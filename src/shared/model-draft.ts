import { z } from 'zod'
import { keyRef, providerKind } from './settings'

export const modelDraft = z
  .object({
    provider: providerKind,
    baseUrl: z.string(),
    keyRef: keyRef.nullable(),
    model: z.string(),
  })
  .strict()

export type ModelDraft = z.infer<typeof modelDraft>
