import { z } from 'zod'
import { projectRule } from './project-rules'
import { defaultHotkeys, hotkeysSchema, hotkeyConflict } from './hotkeys'
import { defaultRecordingSound, recordingSound } from './sounds'

export type KeyRef = string & { readonly __brand: 'KeyRef' }

export const keyRef = z.custom<KeyRef>(
  (value): value is KeyRef => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value),
)

export const theme = z.enum(['gradient', 'graphite', 'noise'])
export type Theme = z.infer<typeof theme>

export const pillDock = z.enum(['left', 'center', 'right', 'notch'])
export const notchLayout = z.enum(['corner', 'wide'])
export type NotchLayout = z.infer<typeof notchLayout>

/** Providers with a fixed URL and a public catalog that lists roles and prices. */
export const hostedProvider = z.enum(['gateway', 'openrouter'])
export const providerKind = z.enum(['openai-compatible', ...hostedProvider.options])

export const providerNames: Record<ProviderKind, string> = {
  gateway: 'Vercel AI Gateway',
  openrouter: 'OpenRouter',
  'openai-compatible': 'OpenAI-compatible',
}

export const isHosted = (provider: ProviderKind): provider is HostedProvider =>
  hostedProvider.safeParse(provider).success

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
      provider: hostedProvider,
      baseUrl: z.null(),
      keyRef,
      model: z.string().trim().min(1),
    })
    .strict(),
])

export const defaultCleanupPrompt =
  'Clean up this dictated text. Fix punctuation, capitalization, and obvious transcription mistakes. Preserve the meaning and language. Return only the cleaned text.'

export const generalSectionId = 'general'

export const dictionarySection = z
  .object({
    id: z.string(),
    name: z.string(),
    words: z.array(z.string()),
  })
  .strict()

export type DictionarySection = z.infer<typeof dictionarySection>

export function dictionaryWords(sections: readonly DictionarySection[]): string[] {
  return sections.flatMap((section) => section.words)
}

const generalSection = () => ({ id: generalSectionId, name: 'General', words: [] })

const dictionary = z.preprocess(
  (value) => {
    if (value === undefined) return [generalSection()]
    if (Array.isArray(value) && value.every((word) => typeof word === 'string'))
      return [{ ...generalSection(), words: value }]

    return value
  },
  z
    .array(dictionarySection)
    .transform((sections) =>
      sections.some((section) => section.id === generalSectionId)
        ? sections
        : [generalSection(), ...sections],
    ),
)

export const settingsSchema = z
  .object({
    pillPosition: z.preprocess(
      (value) => value ?? 'center',
      z.union([pillDock, z.object({ x: z.number().int(), y: z.number().int() }).strict()]),
    ),
    notchLayout: notchLayout.default('corner'),
    hideIdlePill: z.boolean().default(false),
    models: z
      .object({
        transcription: modelConfig.nullable().default(null),
        cleanup: modelConfig.nullable().default(null),
      })
      .strict()
      .default({ transcription: null, cleanup: null }),
    cleanupPrompt: z.string().default(defaultCleanupPrompt),
    dictionary,
    projectRules: z.array(projectRule).default([]),
    hotkeys: hotkeysSchema.default(defaultHotkeys),
    recordingSound: recordingSound.default(defaultRecordingSound),
    pauseMedia: z.boolean().default(true),
    telemetry: z
      .object({
        enabled: z.boolean(),
        installId: z.uuid().nullable(),
        sentUsageId: z.number().int().nonnegative().nullable(),
        pingedDay: z.iso.date().nullable().default(null),
      })
      .strict()
      .default({ enabled: true, installId: null, sentUsageId: 0, pingedDay: null }),
    theme: theme.default('gradient'),
    sidebarOpen: z.boolean().default(true),
  })
  .strict()

export type ProviderKind = z.infer<typeof providerKind>
export type HostedProvider = z.infer<typeof hostedProvider>
export type ModelRole = z.infer<typeof modelRole>
export type ModelConfig = z.infer<typeof modelConfig>
export type Settings = z.infer<typeof settingsSchema>

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  )
}

function salvageObject(
  value: Record<string, unknown>,
  schema: z.ZodObject<Record<string, z.ZodType>>,
  path: string,
  dropped: string[],
): Record<string, unknown> {
  const result: Record<string, unknown> = {}

  for (const [key, original] of Object.entries(value)) {
    const fieldPath = path ? `${path}.${key}` : key
    const field = schema.shape[key]

    if (!Object.hasOwn(schema.shape, key) || field === undefined) {
      dropped.push(fieldPath)
      continue
    }

    let inner: unknown = field

    while (inner instanceof z.ZodDefault) inner = inner.unwrap()

    const candidate =
      inner instanceof z.ZodObject && isPlainObject(original)
        ? salvageObject(original, inner, fieldPath, dropped)
        : original

    if (field.safeParse(candidate).success) {
      result[key] = candidate
    } else {
      dropped.push(fieldPath)
    }
  }

  return result
}

export function salvageSettings(value: unknown): { settings: Settings; dropped: string[] } {
  if (!isPlainObject(value)) {
    return { settings: settingsSchema.parse({}), dropped: ['(file)'] }
  }

  const dropped: string[] = []
  const result = salvageObject(value, settingsSchema, '', dropped)

  const settings = settingsSchema.parse(result)

  if (
    isPlainObject(result.hotkeys) &&
    !Object.hasOwn(result.hotkeys, 'pasteLast') &&
    hotkeyConflict(settings.hotkeys) &&
    !hotkeyConflict({ ...settings.hotkeys, pasteLast: null })
  )
    settings.hotkeys.pasteLast = null

  return { settings, dropped }
}

export function parseSettings(contents: string): Settings {
  try {
    return salvageSettings(JSON.parse(contents)).settings
  } catch {
    return settingsSchema.parse({})
  }
}
