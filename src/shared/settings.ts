import { z } from 'zod'

export type KeyRef = string & { readonly __brand: 'KeyRef' }
export const keyRef = z.custom<KeyRef>((value): value is KeyRef =>
  typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value))
export const providerKind = z.enum(['openai-compatible', 'gateway'])
export const modelRole = z.enum(['transcription', 'cleanup'])
export const baseUrl = z.url().refine(value => {
  const url = URL.parse(value)
  return url !== null && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
}, 'Use an HTTP URL without credentials').nullable()
export const modelConfig = z.discriminatedUnion('provider', [
  z.object({ provider: z.literal('openai-compatible'), baseUrl, keyRef, model: z.string().trim().min(1) }).strict(),
  z.object({ provider: z.literal('gateway'), baseUrl: z.null(), keyRef, model: z.string().trim().min(1) }).strict(),
])
export const defaultCleanupPrompt = 'Clean up this dictated text. Fix punctuation, capitalization, and obvious transcription mistakes. Preserve the meaning and language. Return only the cleaned text.'
export const settingsSchema = z.object({
  pillPosition: z.object({ x: z.number().int(), y: z.number().int() }).strict().nullable().default(null),
  models: z.object({ transcription: modelConfig.nullable().default(null), cleanup: modelConfig.nullable().default(null) }).strict().default({ transcription: null, cleanup: null }),
  cleanupPrompt: z.string().default(defaultCleanupPrompt),
  dictionary: z.array(z.string()).default([]),
}).strict()
export type ProviderKind = z.infer<typeof providerKind>
export type ModelRole = z.infer<typeof modelRole>
export type ModelConfig = z.infer<typeof modelConfig>
export type Settings = z.infer<typeof settingsSchema>

export function parseSettings(contents: string): Settings {
  try {
    return settingsSchema.parse(JSON.parse(contents))
  } catch {
    return settingsSchema.parse({})
  }
}
