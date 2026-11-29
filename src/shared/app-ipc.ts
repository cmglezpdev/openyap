import { z } from 'zod'
import { keyBinding } from './key-binding'
import { hotkeysSchema } from './hotkeys'
import { recordingSound } from './sounds'
import { baseUrl, keyRef, modelConfig, modelRole, providerKind, settingsSchema } from './settings'
import { modelInfo } from './providers'

export const keyView = z.object({ ref: keyRef, lastFour: z.string().length(4).nullable(), binding: keyBinding.nullable() }).strict()
export const settingsView = z.object({ models: settingsSchema.shape.models, hotkeys: hotkeysSchema, recordingSound, pauseMedia: z.boolean(), keys: z.array(keyView) }).strict()
export const requests = {
  getAccessibility: { input: z.undefined(), output: z.enum(['granted', 'denied']) },
  requestAccessibility: { input: z.undefined(), output: z.undefined() },
  getSettings: { input: z.undefined(), output: settingsView },
  addKey: { input: z.object({ key: z.string().trim().min(5).max(8192), provider: providerKind, baseUrl }).strict(), output: keyView },
  saveModelConfig: { input: z.object({ role: modelRole, config: modelConfig.nullable() }).strict(), output: settingsView },
  saveHotkeys: { input: z.object({ hotkeys: hotkeysSchema }).strict(), output: settingsView },
  saveRecordingSound: { input: z.object({ recordingSound }).strict(), output: settingsView },
  savePauseMedia: { input: z.object({ pauseMedia: z.boolean() }).strict(), output: settingsView },
  suspendHotkeys: { input: z.object({ suspended: z.boolean() }).strict(), output: z.undefined() },
  listModels: { input: z.object({ provider: providerKind, baseUrl, keyRef }).strict().refine(value => value.provider !== 'gateway' || value.baseUrl === null, 'Gateway does not accept a base URL'), output: z.array(modelInfo) },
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
export type OpenYapApp = { [K in Request]: (...args: RequestInput<K> extends undefined ? [] : [input: RequestInput<K>]) => Promise<Reply<RequestOutput<K>>> }
export const requestNames = Object.keys(requests).filter((name): name is Request => Object.hasOwn(requests, name))
