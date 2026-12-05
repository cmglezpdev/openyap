import { countWords } from '@shared/words'
import type { HistoryManagement } from '@main/history/management'
import type { Usage } from '@main/storage/usage'
import { availableActions } from '@main/history/actions'
import type { HistoryActions } from '@main/history/actions'
import type { History } from '@main/storage/history'
import { bindingFor, keyMatches } from '@shared/key-binding'
import type { Platform } from '@main/platform/platform'
import { hotkeyConflict } from '@shared/hotkeys'
import { aboutLinks, requests } from '@shared/app-ipc'
import type { Reply, Request, RequestInput, RequestOutput, SettingsView } from '@shared/app-ipc'
import type { KeyRef, Settings } from '@shared/settings'
import type { Providers } from '@main/providers'
import { clean, transcribe } from '@main/providers/operations'
import { withProviderKey } from '@main/providers/errors'
import type { SecretStore } from '@main/secrets/store'
import type { SettingsStore } from '@main/storage/settings'
import type { Updater } from '@main/updates/updater'
import type { LoginItem } from '@main/app/login-item'
import type { Telemetry } from '@main/telemetry/telemetry'

export type AppHandlers = { [K in Request]: (input: RequestInput<K>) => Promise<RequestOutput<K>> }

export function createAppHandlers({
  settings,
  loginItem,
  telemetry,
  secrets,
  providers,
  platform,
  microphone,
  toggleDictation,
  hotkeys,
  history,
  historyWarning,
  usage,
  actions,
  copyText,
  historyManagement,
  updater,
  version,
  openExternal,
}: {
  microphone: { get(): RequestOutput<'getMicrophone'>; request(): Promise<boolean> }
  toggleDictation(): void
  platform: Pick<Platform, 'accessibility' | 'requestAccessibility'>
  hotkeys: { suspend(suspended: boolean): void }
  settings: SettingsStore
  loginItem: LoginItem
  telemetry: Pick<Telemetry, 'setEnabled' | 'preview'>
  secrets: SecretStore
  providers: Providers
  usage: Usage
  history: History
  historyManagement: HistoryManagement
  historyWarning: string | null
  actions: HistoryActions
  copyText(text: string): Promise<void>
  updater: Pick<Updater, 'getState' | 'checkForUpdate' | 'installUpdate'>
  version: string
  openExternal(url: string): Promise<void>
}): AppHandlers {
  const view = async (): Promise<SettingsView> => {
    const keys = await secrets.list()

    const {
      models,
      hotkeys,
      recordingSound,
      pauseMedia,
      cleanupPrompt,
      dictionary,
      projectRules,
      theme,
      sidebarOpen,
      pillPosition,
      hideIdlePill,
    } = settings.get()

    return {
      models,
      hotkeys,
      recordingSound,
      pauseMedia,
      theme,
      openAtLogin: loginItem.get(),
      telemetry: settings.get().telemetry.enabled,
      sidebarOpen,
      cleanupPrompt,
      dictionary,
      projectRules,
      pillPosition: typeof pillPosition === 'string' ? pillPosition : 'custom',
      hideIdlePill,
      keys,
    }
  }

  type Models = Settings['models']
  const deleted = new Map<KeyRef, { before: Models; after: Models }>()
  const roles = ['transcription', 'cleanup'] as const
  let pending: Promise<unknown> = Promise.resolve()

  const mutate = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = pending.catch(() => {}).then(operation)

    pending = result

    return result
  }

  // Queued behind key and model changes, so the keys and the models come from one state. Inside a
  // mutation, call view() instead: waiting on the queue there would wait on itself.
  const getSettings = (): Promise<SettingsView> => mutate(view)

  /** The settings once every queued key and model change is saved. */
  const settled = async (): Promise<Settings> => {
    await pending.catch(() => {})

    return settings.get()
  }

  const sameConfig = (left: Models['cleanup'], right: Models['cleanup']): boolean =>
    left === null
      ? right === null
      : right !== null &&
        left.provider === right.provider &&
        left.baseUrl === right.baseUrl &&
        left.keyRef === right.keyRef &&
        left.model === right.model

  return {
    async openLink({ link }) {
      await openExternal(aboutLinks[link])
    },
    async getUpdate() {
      return { state: updater.getState(), version }
    },
    async checkForUpdate() {
      updater.checkForUpdate()
    },
    async installUpdate() {
      updater.installUpdate()
    },
    getSettings,
    async getMicrophone() {
      return microphone.get()
    },
    requestMicrophone: microphone.request,
    async toggleDictation() {
      toggleDictation()
    },
    async getAccessibility() {
      return platform.accessibility()
    },
    async requestAccessibility() {
      platform.requestAccessibility()
    },
    async checkKey({ key, provider, baseUrl }) {
      await withProviderKey(key, () => providers[provider]({ apiKey: key, baseUrl }).checkKey())
    },
    addKey({ name, key, provider, baseUrl }) {
      return mutate(async () => {
        const ref = await secrets.add(key, bindingFor({ provider, baseUrl }), { name, baseUrl })
        const entry = (await secrets.list()).find((entry) => entry.ref === ref)

        if (!entry) throw new Error('Stored key is missing')

        return entry
      })
    },
    renameKey({ ref, name }) {
      return mutate(async () => {
        await secrets.rename(ref, name)

        return view()
      })
    },
    replaceKey({ ref, key }) {
      return mutate(async () => {
        await secrets.replace(ref, key)

        return view()
      })
    },
    deleteKey({ ref, replacement }) {
      return mutate(async () => {
        const keys = await secrets.list()

        if (!keys.some((key) => key.ref === ref)) throw new Error('Stored key is missing')
        if (replacement === ref) throw new Error('Choose another key')

        const key = keys.find((key) => key.ref === replacement)

        if (replacement && !key) throw new Error('Stored key is missing')

        const before = settings.get().models
        const after = { ...before }

        for (const role of roles) {
          const config = before[role]

          if (config?.keyRef !== ref) continue
          if (key) {
            if (!keyMatches(key.binding, config))
              throw new Error('Replacement key does not match this provider')

            await secrets.read(key.ref, config)
            after[role] = { ...config, keyRef: key.ref }
          } else after[role] = null
        }

        // Persist role changes first. A crash can leave an unused key, never a missing referenced key.
        await settings.update({ models: after })
        await secrets.delete(ref)
        deleted.set(ref, { before, after })

        return view()
      })
    },
    restoreKey({ ref }) {
      return mutate(async () => {
        const snapshot = deleted.get(ref)

        if (!snapshot) throw new Error('This key cannot be restored')

        await secrets.restore(ref)

        await settings.update((current) => {
          const models = { ...current.models }

          for (const role of roles)
            if (
              snapshot.before[role]?.keyRef === ref &&
              sameConfig(models[role], snapshot.after[role])
            )
              models[role] = snapshot.before[role]

          return { models }
        })

        deleted.delete(ref)

        return view()
      })
    },
    saveModelConfig({ role, config }) {
      return mutate(async () => {
        if (config) {
          if (config.provider === 'gateway' && config.baseUrl !== null)
            throw new Error('Gateway does not accept a base URL')

          await secrets.read(config.keyRef, config)
        }

        await settings.update((current) => ({ models: { ...current.models, [role]: config } }))

        return view()
      })
    },
    async saveHotkeys({ hotkeys: next }) {
      const conflict = hotkeyConflict(next)

      if (conflict) throw new Error(conflict)

      await settings.update({ hotkeys: next })

      return getSettings()
    },
    async saveRecordingSound({ recordingSound }) {
      await settings.update({ recordingSound })

      return getSettings()
    },
    async savePauseMedia({ pauseMedia }) {
      await settings.update({ pauseMedia })

      return getSettings()
    },
    async saveOpenAtLogin({ openAtLogin }) {
      loginItem.set(openAtLogin)

      if (loginItem.get() !== openAtLogin)
        throw new Error(
          'macOS did not change the login item. Check System Settings > General > Login Items.',
        )

      return getSettings()
    },
    async saveTelemetry({ enabled }) {
      await telemetry.setEnabled(enabled)

      return getSettings()
    },
    getTelemetryPreview: () => telemetry.preview(),
    async savePillPosition({ pillPosition }) {
      await settings.update({ pillPosition })

      return getSettings()
    },
    async saveHideIdlePill({ hideIdlePill }) {
      await settings.update({ hideIdlePill })

      return getSettings()
    },
    async saveTheme({ theme }) {
      await settings.update({ theme })

      return getSettings()
    },
    async saveSidebarOpen({ sidebarOpen }) {
      await settings.update({ sidebarOpen })

      return getSettings()
    },
    async suspendHotkeys({ suspended }) {
      hotkeys.suspend(suspended)
    },
    async saveCleanupPrompt({ cleanupPrompt }) {
      await settings.update({ cleanupPrompt })

      return getSettings()
    },
    async testCleanup({ text, prompt }) {
      const { models, dictionary } = await settled()
      const config = models.cleanup

      if (!config) throw new Error('Cleanup model is not configured')

      const apiKey = await secrets.read(config.keyRef, config)
      const started = performance.now()

      const {
        text: result,
        inputTokens,
        outputTokens,
        costUsd,
      } = await withProviderKey(apiKey, () =>
        clean(providers[config.provider]({ apiKey, baseUrl: config.baseUrl }), config.model, {
          rawText: text,
          prompt,
          dictionary,
        }),
      )

      return {
        text: result,
        elapsedMs: performance.now() - started,
        inputTokens,
        outputTokens,
        costUsd,
      }
    },
    async transcribeSample({ audio }) {
      const config = (await settled()).models.transcription

      if (!config) throw new Error('Transcription model is not configured')

      const apiKey = await secrets.read(config.keyRef, config)

      const { text } = await withProviderKey(apiKey, () =>
        transcribe(
          providers[config.provider]({ apiKey, baseUrl: config.baseUrl }),
          config.model,
          audio,
        ),
      )

      return { text }
    },
    async saveDictionary({ dictionary }) {
      await settings.update({ dictionary })

      return getSettings()
    },
    async saveProjectRules({ projectRules }) {
      await settings.update({ projectRules })

      return getSettings()
    },
    async listUsage() {
      return usage.list()
    },
    async listHistory({ limit, ...query }) {
      const { rows, more, total } = history.list(limit, query)

      return {
        more,
        total,
        warning: historyWarning,
        entries: rows.map((row) => {
          const hasAudio = historyManagement.hasAudio(row)

          return {
            id: row.id,
            startedAt: row.startedAt,
            state: row.state,
            text: row.finalText ?? row.rawText,
            rawText: row.finalText !== null && row.rawText !== row.finalText ? row.rawText : null,
            words:
              (row.finalText ?? row.rawText) === null
                ? null
                : countWords(row.finalText ?? row.rawText ?? ''),
            costUsd: row.costUsd,
            audioSeconds: row.audioSeconds,
            hasAudio,
            error: row.error,
            cleanupError: row.cleanupError,
            target: row.target,
            actions: availableActions(row).filter((action) => hasAudio || action !== 'transcribe'),
            busy: actions.isBusy(row.id),
          }
        }),
      }
    },
    async listHistoryFilters() {
      return history.filters()
    },
    async historyStorage() {
      return historyManagement.storage()
    },
    async deleteHistoryEntry({ id }) {
      historyManagement.deleteEntry(id)
    },
    async undoDeleteHistoryEntry({ id }) {
      historyManagement.undoDeleteEntry(id)
    },
    async clearHistory() {
      historyManagement.clear()
    },
    async deleteHistoryAudio() {
      historyManagement.deleteAudio()
    },
    async revealHistoryAudio({ id }) {
      historyManagement.revealAudio(id)
    },
    async listDictatedApps() {
      return history.apps()
    },
    async runHistoryAction({ id, action }) {
      await actions.run(id, action)
    },
    async copyHistoryText({ id }) {
      const row = history.get(id)
      const text = row?.finalText ?? row?.rawText

      if (!text) throw new Error('This dictation has no text to copy')

      await copyText(text)
    },
    async listModels({ provider, baseUrl, keyRef }) {
      if (provider === 'gateway' && baseUrl !== null)
        throw new Error('Gateway does not accept a base URL')

      if (provider === 'gateway')
        return providers.gateway({ apiKey: '', baseUrl: null }).listModels()
      if (!keyRef) throw new Error('Choose an API key to list models')

      const apiKey = await secrets.read(keyRef, { provider, baseUrl })

      return withProviderKey(apiKey, () => providers[provider]({ apiKey, baseUrl }).listModels())
    },
  }
}

export async function handleAppRequest<K extends Request>(
  handlers: AppHandlers,
  name: K,
  input: unknown,
): Promise<Reply<RequestOutput<K>>> {
  try {
    const parsed = requests[name].input.parse(input) as RequestInput<K>
    const value = requests[name].output.parse(await handlers[name](parsed)) as RequestOutput<K>

    return { ok: true, value }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Request failed' }
  }
}
