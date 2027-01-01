import { z } from 'zod'
import { audioRetentionDays } from './history'
import { projectRule } from './project-rules'
import { defaultHotkeys, hotkeysSchema, hotkeyConflict } from './hotkeys'
import { defaultRecordingSound, recordingSound } from './sounds'
import { defaultCleanupPrompt } from './cleanup/prompt'
import { savedDictionary } from './dictionary/schema'
import { microphone } from './microphone'
import { modelConfig } from './models'
import { notchLayout, pillDock } from './pill'
import { theme } from './theme'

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
    setupDone: z.boolean().default(false),
    cleanupPrompt: z.string().default(defaultCleanupPrompt),
    dictionary: savedDictionary,
    projectRules: z.array(projectRule).default([]),
    hotkeys: hotkeysSchema.default(defaultHotkeys),
    microphone: microphone.default(null),
    recordingSound: recordingSound.default(defaultRecordingSound),
    pauseMedia: z.boolean().default(true),
    audioRetentionDays: audioRetentionDays.default(null),
    keepCancelled: z.boolean().default(false),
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

const telemetryFields = settingsSchema.shape.telemetry.unwrap().shape
const sharingOff = { enabled: false, installId: null, sentUsageId: null, pingedDay: null }

export function salvageSettings(value: unknown): { settings: Settings; dropped: string[] } {
  if (!isPlainObject(value)) {
    return { settings: settingsSchema.parse({ telemetry: sharingOff }), dropped: ['(file)'] }
  }

  const dropped: string[] = []
  const result = salvageObject(value, settingsSchema, '', dropped)

  if (
    Object.hasOwn(value, 'telemetry') &&
    (!Object.hasOwn(result, 'telemetry') ||
      dropped.some(
        (path) =>
          path.startsWith('telemetry.') &&
          Object.hasOwn(telemetryFields, path.slice('telemetry.'.length)),
      ))
  )
    result.telemetry = sharingOff

  const settings = settingsSchema.parse(result)

  if (
    isPlainObject(result.hotkeys) &&
    !Object.hasOwn(result.hotkeys, 'pasteLast') &&
    hotkeyConflict(settings.hotkeys) &&
    !hotkeyConflict({ ...settings.hotkeys, pasteLast: null })
  )
    settings.hotkeys.pasteLast = null

  if (!Object.hasOwn(result, 'setupDone') && settings.models.transcription !== null)
    settings.setupDone = true

  return { settings, dropped }
}

export function parseSettings(contents: string): Settings {
  return salvageSettings(JSON.parse(contents)).settings
}
