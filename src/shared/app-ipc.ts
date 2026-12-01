import { usageEntry } from './usage'
import { z } from 'zod'
import { deliveryTarget } from './delivery'
import { dictatedApp, historyAction, historyFilters, historyQuery } from './history'
import { sessionId } from './session'
import { keyBinding } from './key-binding'
import { hotkeysSchema } from './hotkeys'
import { recordingSound } from './sounds'
import { baseUrl, keyRef, modelConfig, modelRole, providerKind, settingsSchema } from './settings'
import { modelInfo } from './providers'

export const keyView = z
  .object({
    ref: keyRef,
    lastFour: z.string().length(4).nullable(),
    binding: keyBinding.nullable(),
  })
  .strict()

export const settingsView = z
  .object({
    models: settingsSchema.shape.models,
    hotkeys: hotkeysSchema,
    recordingSound,
    pauseMedia: z.boolean(),
    theme: settingsSchema.shape.theme.removeDefault(),
    sidebarOpen: z.boolean(),
    cleanupPrompt: settingsSchema.shape.cleanupPrompt,
    dictionary: settingsSchema.shape.dictionary,
    projectRules: settingsSchema.shape.projectRules,
    keys: z.array(keyView),
  })
  .strict()

export const historyEntry = z
  .object({
    id: sessionId,
    startedAt: z.number(),
    state: z.enum([
      'transcribing',
      'cleaning',
      'ready',
      'delivering',
      'delivered',
      'recovered',
      'failed',
    ]),
    text: z.string().nullable(),
    rawText: z.string().nullable(),
    words: z.number().int().nonnegative().nullable(),
    costUsd: z.number().nonnegative().nullable(),
    audioSeconds: z.number().nonnegative().nullable(),
    hasAudio: z.boolean(),
    error: z.string().nullable(),
    cleanupError: z.string().nullable(),
    target: deliveryTarget.nullable(),
    actions: z.array(historyAction),
    busy: z.boolean(),
  })
  .strict()

export type HistoryEntry = z.infer<typeof historyEntry>
export const appPage = z.enum(['settings', 'dictionary', 'prompt', 'history', 'analytics'])

export const appEvents = {
  usageChanged: z.undefined(),
  historyChanged: z.undefined(),
  navigate: appPage,
}

export type AppEvent = keyof typeof appEvents
export type AppEventPayload<K extends AppEvent> = z.infer<(typeof appEvents)[K]>

export const requests = {
  getAccessibility: { input: z.undefined(), output: z.enum(['granted', 'denied']) },
  requestAccessibility: { input: z.undefined(), output: z.undefined() },
  getSettings: { input: z.undefined(), output: settingsView },
  addKey: {
    input: z
      .object({ key: z.string().trim().min(5).max(8192), provider: providerKind, baseUrl })
      .strict()
      .refine(
        (value) => value.provider !== 'gateway' || value.baseUrl === null,
        'Gateway does not accept a base URL',
      ),
    output: keyView,
  },
  saveModelConfig: {
    input: z.object({ role: modelRole, config: modelConfig.nullable() }).strict(),
    output: settingsView,
  },
  saveHotkeys: { input: z.object({ hotkeys: hotkeysSchema }).strict(), output: settingsView },
  saveRecordingSound: { input: z.object({ recordingSound }).strict(), output: settingsView },
  savePauseMedia: { input: z.object({ pauseMedia: z.boolean() }).strict(), output: settingsView },
  saveTheme: {
    input: z.object({ theme: settingsSchema.shape.theme.removeDefault() }).strict(),
    output: settingsView,
  },
  saveSidebarOpen: {
    input: z.object({ sidebarOpen: z.boolean() }).strict(),
    output: settingsView,
  },
  suspendHotkeys: { input: z.object({ suspended: z.boolean() }).strict(), output: z.undefined() },
  saveCleanupPrompt: {
    input: z.object({ cleanupPrompt: z.string().trim().min(1).max(20000) }).strict(),
    output: settingsView,
  },
  saveDictionary: {
    input: z
      .object({
        dictionary: z
          .array(
            z
              .string()
              .trim()
              .min(1, 'Enter a word')
              .max(100, 'Keep each entry to 100 characters or fewer'),
          )
          .max(1000, 'The dictionary holds up to 1000 entries')
          .transform((words) => [...new Set(words)]),
      })
      .strict(),
    output: settingsView,
  },
  saveProjectRules: {
    input: z.object({ projectRules: settingsSchema.shape.projectRules.removeDefault() }).strict(),
    output: settingsView,
  },
  listUsage: { input: z.undefined(), output: z.array(usageEntry) },
  listHistory: {
    input: historyQuery,
    output: z
      .object({
        entries: z.array(historyEntry),
        total: z.number().int().nonnegative(),
        more: z.boolean(),
        warning: z.string().nullable(),
      })
      .strict(),
  },
  listHistoryFilters: { input: z.undefined(), output: historyFilters },
  historyStorage: {
    input: z.undefined(),
    output: z
      .object({ bytes: z.number().nonnegative(), files: z.number().int().nonnegative() })
      .strict(),
  },
  deleteHistoryEntry: { input: z.object({ id: sessionId }).strict(), output: z.undefined() },
  undoDeleteHistoryEntry: { input: z.object({ id: sessionId }).strict(), output: z.undefined() },
  clearHistory: { input: z.undefined(), output: z.undefined() },
  deleteHistoryAudio: { input: z.undefined(), output: z.undefined() },
  revealHistoryAudio: { input: z.object({ id: sessionId }).strict(), output: z.undefined() },
  listDictatedApps: { input: z.undefined(), output: z.array(dictatedApp) },
  runHistoryAction: {
    input: z.object({ id: sessionId, action: historyAction }).strict(),
    output: z.undefined(),
  },
  copyHistoryText: { input: z.object({ id: sessionId }).strict(), output: z.undefined() },
  listModels: {
    input: z
      .object({ provider: providerKind, baseUrl, keyRef })
      .strict()
      .refine(
        (value) => value.provider !== 'gateway' || value.baseUrl === null,
        'Gateway does not accept a base URL',
      ),
    output: z.array(modelInfo),
  },
}

export type Request = keyof typeof requests
export type RequestInput<K extends Request> = z.infer<(typeof requests)[K]['input']>
export type RequestOutput<K extends Request> = z.infer<(typeof requests)[K]['output']>
export type SettingsView = z.infer<typeof settingsView>

export function replySchema<T extends z.ZodType>(value: T) {
  return z.discriminatedUnion('ok', [
    z.object({ ok: z.literal(true), value }).strict(),
    z.object({ ok: z.literal(false), error: z.string() }).strict(),
  ])
}

export type Reply<T> = z.infer<ReturnType<typeof replySchema<z.ZodType<T>>>>

export type OpenYapApp = {
  [K in Request]: (
    ...args: RequestInput<K> extends undefined ? [] : [input: RequestInput<K>]
  ) => Promise<Reply<RequestOutput<K>>>
} & {
  [K in AppEvent as `on${Capitalize<K>}`]: (
    listener: (payload: AppEventPayload<K>) => void,
  ) => () => void
}

export const requestNames = Object.keys(requests).filter((name): name is Request =>
  Object.hasOwn(requests, name),
)
