import { usageEntry } from './usage'
import { z } from 'zod'
import { deliveryTarget } from './delivery'
import { dictatedApp, historyAction, historyFilters, historyQuery } from './history'
import { sessionId } from './session'
import { keyBinding } from './key-binding'
import { hotkeysSchema } from './hotkeys'
import { recordingSound } from './sounds'
import {
  dictionaryWords,
  generalSectionId,
  baseUrl,
  cleanupPrompt,
  keyName,
  keyRef,
  keySecret,
  modelConfig,
  modelRole,
  providerKind,
  pillDock,
  notchLayout,
  settingsSchema,
} from './settings'
import { maxAudioBytes } from './ipc'
import { modelInfo } from './providers'
import { updateStateSchema } from './update'
import { telemetryBatch } from './telemetry'

export const keyView = z
  .object({
    ref: keyRef,
    name: keyName,
    baseUrl,
    createdAt: z.iso.datetime().nullable(),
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
    openAtLogin: z.boolean(),
    telemetry: z.boolean(),
    pillPosition: z.union([pillDock, z.literal('custom')]),
    hideIdlePill: z.boolean(),
    notchLayout,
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

export const appPage = z.enum([
  'history',
  'analytics',
  'dictionary',
  'speech',
  'cleanup',
  'keys',
  'settings',
  'about',
])

export const aboutLinks = {
  source: 'https://github.com/cmglezpdev/openyap',
  website: 'https://openyap.cmglezp.dev',
  issues: 'https://github.com/cmglezpdev/openyap/issues',
  github: 'https://github.com/cmglezpdev',
  linkedin: 'https://www.linkedin.com/in/cmglezpdev/',
  x: 'https://x.com/cmglezpdev',
  portfolio: 'https://cmglezp.dev',
  email: 'mailto:carlos@cmglezp.dev',
  license: 'https://github.com/cmglezpdev/openyap/blob/main/LICENSE',
} as const

export const aboutLink = z.enum(
  Object.keys(aboutLinks).filter((key): key is keyof typeof aboutLinks =>
    Object.hasOwn(aboutLinks, key),
  ),
)

export type AboutLink = z.infer<typeof aboutLink>

export const appEvents = {
  update: updateStateSchema,
  usageChanged: z.undefined(),
  pillPositionChanged: settingsView.shape.pillPosition,
  historyChanged: z.undefined(),
  navigate: appPage,
}

export type AppEvent = keyof typeof appEvents
export type AppEventPayload<K extends AppEvent> = z.infer<(typeof appEvents)[K]>

export const microphoneAccess = z.enum(['not-determined', 'granted', 'denied', 'restricted'])
export type MicrophoneAccess = z.infer<typeof microphoneAccess>

export const requests = {
  openLink: { input: z.object({ link: aboutLink }).strict(), output: z.undefined() },
  getUpdate: {
    input: z.undefined(),
    output: z.object({ state: updateStateSchema, version: z.string() }).strict(),
  },
  checkForUpdate: { input: z.undefined(), output: z.undefined() },
  installUpdate: { input: z.undefined(), output: z.undefined() },
  getMicrophone: { input: z.undefined(), output: microphoneAccess },
  requestMicrophone: { input: z.undefined(), output: z.boolean() },
  toggleDictation: { input: z.undefined(), output: z.undefined() },
  getAccessibility: { input: z.undefined(), output: z.enum(['granted', 'denied']) },
  requestAccessibility: { input: z.undefined(), output: z.undefined() },
  getSettings: { input: z.undefined(), output: settingsView },
  addKey: {
    input: z
      .object({ name: keyName, key: keySecret, provider: providerKind, baseUrl })
      .strict()
      .refine(
        (value) => value.provider !== 'gateway' || value.baseUrl === null,
        'Gateway does not accept a base URL',
      ),
    output: keyView,
  },
  /** Fails when the provider refuses the key or cannot be reached. Nothing is stored. */
  checkKey: {
    input: z
      .object({ key: keySecret, provider: providerKind, baseUrl })
      .strict()
      .refine(
        (value) => value.provider !== 'gateway' || value.baseUrl === null,
        'Gateway does not accept a base URL',
      ),
    output: z.undefined(),
  },
  renameKey: { input: z.object({ ref: keyRef, name: keyName }).strict(), output: settingsView },
  replaceKey: { input: z.object({ ref: keyRef, key: keySecret }).strict(), output: settingsView },
  /** Roles that use the key switch to `replacement`, or lose their model when it is null. */
  deleteKey: {
    input: z.object({ ref: keyRef, replacement: keyRef.nullable() }).strict(),
    output: settingsView,
  },
  /** Undoes a delete of this run: the key and the roles that still have what the delete left. */
  restoreKey: { input: z.object({ ref: keyRef }).strict(), output: settingsView },
  saveModelConfig: {
    input: z.object({ role: modelRole, config: modelConfig.nullable() }).strict(),
    output: settingsView,
  },
  saveHotkeys: { input: z.object({ hotkeys: hotkeysSchema }).strict(), output: settingsView },
  saveRecordingSound: { input: z.object({ recordingSound }).strict(), output: settingsView },
  savePauseMedia: { input: z.object({ pauseMedia: z.boolean() }).strict(), output: settingsView },
  saveOpenAtLogin: { input: z.object({ openAtLogin: z.boolean() }).strict(), output: settingsView },
  saveTelemetry: { input: z.object({ enabled: z.boolean() }).strict(), output: settingsView },
  getTelemetryPreview: { input: z.undefined(), output: telemetryBatch },
  savePillPosition: {
    input: z.object({ pillPosition: pillDock }).strict(),
    output: settingsView,
  },
  saveNotchLayout: {
    input: z.object({ notchLayout }).strict(),
    output: settingsView,
  },
  saveHideIdlePill: {
    input: z.object({ hideIdlePill: z.boolean() }).strict(),
    output: settingsView,
  },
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
    input: z.object({ cleanupPrompt }).strict(),
    output: settingsView,
  },
  /** Runs the saved cleanup model and dictionary with an unsaved prompt. It records no usage. */
  testCleanup: {
    input: z.object({ text: z.string().trim().min(1).max(20000), prompt: cleanupPrompt }).strict(),
    output: z
      .object({
        text: z.string(),
        elapsedMs: z.number().nonnegative(),
        inputTokens: z.number().nonnegative().nullable(),
        outputTokens: z.number().nonnegative().nullable(),
        costUsd: z.number().nonnegative().nullable(),
      })
      .strict(),
  },
  /** Transcribes audio from the app window with the saved model. It records no usage. */
  transcribeSample: {
    input: z
      .object({
        audio: z
          .instanceof(Uint8Array)
          .refine((bytes) => bytes.byteLength > 0 && bytes.byteLength <= maxAudioBytes),
      })
      .strict(),
    output: z.object({ text: z.string() }).strict(),
  },
  saveDictionary: {
    input: z
      .object({
        dictionary: z
          .array(
            z
              .object({
                id: z.string().min(1),
                name: z
                  .string()
                  .trim()
                  .min(1, 'Enter a section name')
                  .max(40, 'Keep section names to 40 characters or fewer'),
                words: z.array(
                  z
                    .string()
                    .trim()
                    .min(1, 'Enter a word')
                    .max(100, 'Keep each entry to 100 characters or fewer'),
                ),
              })
              .strict(),
          )
          .refine(
            (sections) => dictionaryWords(sections).length <= 1000,
            'The dictionary holds up to 1000 entries',
          )
          .refine(
            (sections) => new Set(sections.map((section) => section.id)).size === sections.length,
            'Section ids must be unique',
          )
          .refine(
            (sections) =>
              new Set(sections.map((section) => section.name.toLocaleLowerCase())).size ===
              sections.length,
            'A section with that name already exists',
          )
          .refine(
            (sections) => sections.some((section) => section.id === generalSectionId),
            'General is required',
          )
          .refine(
            (sections) =>
              sections.every(
                (section) => section.id !== generalSectionId || section.name === 'General',
              ),
            'General cannot be renamed',
          )
          .transform((sections) => {
            const seen = new Set<string>()

            return sections.map((section) => ({
              ...section,
              words: section.words.filter((word) => {
                const key = word.normalize('NFC').toLocaleLowerCase()

                if (seen.has(key)) return false

                seen.add(key)

                return true
              }),
            }))
          }),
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
      .object({ provider: providerKind, baseUrl, keyRef: keyRef.nullable() })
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
