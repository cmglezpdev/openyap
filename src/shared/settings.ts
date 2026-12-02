import { z } from 'zod'
import { projectRule } from './project-rules'
import { defaultHotkeys, hotkeysSchema } from './hotkeys'
import { defaultRecordingSound, recordingSound } from './sounds'

export type KeyRef = string & { readonly __brand: 'KeyRef' }

export const keyRef = z.custom<KeyRef>(
  (value): value is KeyRef => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value),
)

export const theme = z.enum(['gradient', 'graphite', 'noise'])
export type Theme = z.infer<typeof theme>

export const pillDock = z.enum(['left', 'center', 'right'])

export const providerKind = z.enum(['openai-compatible', 'gateway'])
export const modelRole = z.enum(['transcription', 'cleanup'])

export const keyName = z
  .string()
  .trim()
  .min(1, 'Enter a name')
  .max(60, 'Keep the name to 60 characters or fewer')

export const keySecret = z.string().trim().min(5, 'Enter at least 5 characters').max(8192)
export const cleanupPrompt = z.string().trim().min(1).max(20000)

export const baseUrlMessage =
  'Enter a full URL starting with https:// (http:// is allowed for localhost). Do not include credentials, a query string, or a fragment.'

export const baseUrl = z
  .string()
  .trim()
  .transform((value) => value.replace(/\/+$/, ''))
  .refine((value) => {
    const url = URL.parse(value)

    return (
      /^https?:\/\//i.test(value) &&
      url !== null &&
      (url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) &&
      !url.username &&
      !url.password &&
      !value.includes('?') &&
      !value.includes('#')
    )
  }, baseUrlMessage)
  .nullable()

export const modelConfig = z.discriminatedUnion('provider', [
  z
    .object({
      provider: z.literal('openai-compatible'),
      baseUrl,
      keyRef,
      model: z.string().trim().min(1),
    })
    .strict(),
  z
    .object({
      provider: z.literal('gateway'),
      baseUrl: z.null(),
      keyRef,
      model: z.string().trim().min(1),
    })
    .strict(),
])

export const defaultCleanupPrompt =
  'Clean up this dictated text. Fix punctuation, capitalization, and obvious transcription mistakes. Preserve the meaning and language. Return only the cleaned text.'

export const settingsSchema = z
  .object({
    pillPosition: z.preprocess(
      (value) => value ?? 'center',
      z.union([pillDock, z.object({ x: z.number().int(), y: z.number().int() }).strict()]),
    ),
    hideIdlePill: z.boolean().default(false),
    models: z
      .object({
        transcription: modelConfig.nullable().default(null),
        cleanup: modelConfig.nullable().default(null),
      })
      .strict()
      .default({ transcription: null, cleanup: null }),
    cleanupPrompt: z.string().default(defaultCleanupPrompt),
    dictionary: z.array(z.string()).default([]),
    projectRules: z.array(projectRule).default([]),
    hotkeys: hotkeysSchema.default(defaultHotkeys),
    recordingSound: recordingSound.default(defaultRecordingSound),
    pauseMedia: z.boolean().default(true),
    theme: theme.default('gradient'),
    sidebarOpen: z.boolean().default(true),
  })
  .strict()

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
