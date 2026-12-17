import type { HistoryManagement } from '@main/history/management'
import type { Usage } from '@main/storage/usage'
import type { HistoryActions } from '@main/history/actions'
import type { History } from '@main/storage/history'
import type { Platform } from '@main/platform/platform'
import { aboutLinks, requests } from '@shared/app-ipc'
import type { Reply, Request, RequestInput, RequestOutput } from '@shared/app-ipc'
import type { Providers } from '@main/providers'
import type { Pipeline } from '@main/models/pipeline'
import type { SavedModels } from '@main/models/saved-models'
import type { SecretStore } from '@main/secrets/store'
import type { SettingsStore } from '@main/storage/settings'
import type { Updater } from '@main/updates/updater'
import type { LoginItem } from '@main/app/login-item'
import type { Telemetry } from '@main/telemetry/telemetry'
import { createSettingsView } from './handlers/settings-view'
import { createSettingsHandlers } from './handlers/settings'
import { createModelsHandlers } from './handlers/models'
import { createHistoryHandlers } from './handlers/history'

export type AppHandlers = { [K in Request]: (input: RequestInput<K>) => Promise<RequestOutput<K>> }

export function createAppHandlers({
  settings,
  loginItem,
  telemetry,
  secrets,
  providers,
  pipeline,
  savedModels,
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
  pipeline: Pick<Pipeline, 'cleanSample' | 'transcribeSample'>
  savedModels: SavedModels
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
  const settingsView = createSettingsView({ settings, loginItem, secrets })

  return {
    ...createSettingsHandlers({ settings, loginItem, telemetry, settingsView }),
    ...createModelsHandlers({ secrets, providers, pipeline, savedModels, settingsView }),
    ...createHistoryHandlers({
      history,
      historyWarning,
      usage,
      actions,
      copyText,
      historyManagement,
    }),
    async openLink({ link }) {
      await openExternal(aboutLinks[link])
    },
    async openRelease({ version }) {
      await openExternal(`${aboutLinks.source}/releases${version ? `/tag/v${version}` : ''}`)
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
    getTelemetryPreview: () => telemetry.preview(),
    async suspendHotkeys({ suspended }) {
      hotkeys.suspend(suspended)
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
