import { countWords } from '@shared/words'
import type { HistoryManagement } from './history-management'
import type { Usage } from './storage/usage'
import { availableActions } from './history-actions'
import type { HistoryActions } from './history-actions'
import type { History } from './storage/history'
import { bindingFor } from '@shared/key-binding'
import type { Platform } from './platform/platform'
import { hotkeyConflict } from '@shared/hotkeys'
import { requests } from '@shared/app-ipc'
import type { Reply, Request, RequestInput, RequestOutput, SettingsView } from '@shared/app-ipc'
import type { KeyRef } from '@shared/settings'
import type { Providers } from './providers'
import { withProviderKey } from './providers/errors'
import type { SecretStore } from './secrets/store'
import type { SettingsStore } from './storage/settings'

export type AppHandlers = { [K in Request]: (input: RequestInput<K>) => Promise<RequestOutput<K>> }

export function createAppHandlers({
  settings,
  secrets,
  providers,
  platform,
  hotkeys,
  history,
  historyWarning,
  usage,
  actions,
  copyText,
  historyManagement,
}: {
  platform: Pick<Platform, 'accessibility' | 'requestAccessibility'>
  hotkeys: { suspend(suspended: boolean): void }
  settings: SettingsStore
  secrets: SecretStore
  providers: Providers
  usage: Usage
  history: History
  historyManagement: HistoryManagement
  historyWarning: string | null
  actions: HistoryActions
  copyText(text: string): Promise<void>
}): AppHandlers {
  const getSettings = async (): Promise<SettingsView> => {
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
    } = settings.get()

    return {
      models,
      hotkeys,
      recordingSound,
      pauseMedia,
      theme,
      sidebarOpen,
      cleanupPrompt,
      dictionary,
      projectRules,
      keys: await secrets.list(),
    }
  }

  return {
    getSettings,
    async getAccessibility() {
      return platform.accessibility()
    },
    async requestAccessibility() {
      platform.requestAccessibility()
    },
    async addKey({ key, provider, baseUrl }) {
      const ref = await secrets.add(key, bindingFor({ provider, baseUrl }))

      return { ref, lastFour: key.slice(-4), binding: bindingFor({ provider, baseUrl }) }
    },
    async saveModelConfig({ role, config }) {
      if (config) {
        if (config.provider === 'gateway' && config.baseUrl !== null)
          throw new Error('Gateway does not accept a base URL')

        await secrets.read(config.keyRef, config)
      }

      await settings.update((current) => ({ models: { ...current.models, [role]: config } }))

      return getSettings()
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

      const apiKey = await secrets.read(keyRef, { provider, baseUrl })

      return withProviderKey(apiKey, () => providers[provider]({ apiKey, baseUrl }).listModels())
    },
  }
}

export async function pruneUnusedKeys(
  settings: SettingsStore,
  secrets: SecretStore,
): Promise<void> {
  if (!settings.loadedFromFile()) return

  const refs = Object.values(settings.get().models).flatMap((model) =>
    model ? [model.keyRef] : [],
  ) satisfies KeyRef[]

  if (refs.length > 0) await secrets.retain(refs)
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
