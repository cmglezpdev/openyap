import type { SettingsView } from '@shared/app-ipc'
import type { Settings } from '@shared/settings'
import type { SecretStore } from '@main/secrets/store'
import type { SettingsStore } from '@main/storage/settings'
import type { LoginItem } from '@main/app/login-item'

export function createSettingsView({
  settings,
  loginItem,
  secrets,
}: {
  settings: SettingsStore
  loginItem: LoginItem
  secrets: SecretStore
}) {
  const view = async (): Promise<SettingsView> => {
    const keys = await secrets.list()

    const {
      models,
      hotkeys,
      microphone,
      recordingSound,
      pauseMedia,
      audioRetentionDays,
      keepCancelled,
      cleanupPrompt,
      dictionary,
      projectRules,
      theme,
      sidebarOpen,
      setupDone,
      pillPosition,
      hideIdlePill,
      notchLayout,
    } = settings.get()

    return {
      models,
      hotkeys,
      microphone,
      recordingSound,
      pauseMedia,
      audioRetentionDays,
      keepCancelled,
      theme,
      openAtLogin: loginItem.get(),
      telemetry: settings.get().telemetry.enabled,
      sidebarOpen,
      setupDone,
      cleanupPrompt,
      dictionary,
      projectRules,
      pillPosition: typeof pillPosition === 'string' ? pillPosition : 'custom',
      hideIdlePill,
      notchLayout,
      keys,
    }
  }

  let pending: Promise<unknown> = Promise.resolve()

  const mutate = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = pending.catch(() => {}).then(operation)

    pending = result

    return result
  }

  // Queued behind key and model changes, so the keys and the models come from one state. Inside a
  // mutation, call view() instead: waiting on the queue there would wait on itself.
  const getSettings = (): Promise<SettingsView> => mutate(view)

  const settled = async (): Promise<Settings> => {
    await pending.catch(() => {})

    return settings.get()
  }

  return { view, mutate, getSettings, settled }
}
