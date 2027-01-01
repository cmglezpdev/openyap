import { hotkeyConflict } from '@shared/hotkeys'
import type { SettingsStore } from '@main/storage/settings'
import type { LoginItem } from '@main/app/login-item'
import { appErrors } from '@main/app/errors'
import type { Telemetry } from '@main/telemetry/telemetry'
import type { AppHandlers } from '@main/ipc/app-handlers'
import type { createSettingsView } from './settings-view'

export function createSettingsHandlers({
  settings,
  loginItem,
  telemetry,
  settingsView: { getSettings },
}: {
  settings: SettingsStore
  loginItem: LoginItem
  telemetry: Pick<Telemetry, 'setEnabled'>
  settingsView: Pick<ReturnType<typeof createSettingsView>, 'getSettings'>
}): Pick<
  AppHandlers,
  | 'getSettings'
  | 'saveHotkeys'
  | 'saveMicrophone'
  | 'saveRecordingSound'
  | 'savePauseMedia'
  | 'saveAudioRetention'
  | 'saveKeepCancelled'
  | 'saveOpenAtLogin'
  | 'saveTelemetry'
  | 'savePillPosition'
  | 'saveNotchLayout'
  | 'saveHideIdlePill'
  | 'saveTheme'
  | 'saveSidebarOpen'
  | 'saveCleanupPrompt'
  | 'saveDictionary'
  | 'saveProjectRules'
> {
  return {
    getSettings,
    async saveHotkeys({ hotkeys: next }) {
      const conflict = hotkeyConflict(next)

      if (conflict) throw new Error(conflict)

      await settings.update({ hotkeys: next })

      return getSettings()
    },
    async saveMicrophone({ microphone }) {
      await settings.update({ microphone })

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
    async saveAudioRetention({ audioRetentionDays }) {
      await settings.update({ audioRetentionDays })

      return getSettings()
    },
    async saveKeepCancelled({ keepCancelled }) {
      await settings.update({ keepCancelled })

      return getSettings()
    },
    async saveOpenAtLogin({ openAtLogin }) {
      loginItem.set(openAtLogin)

      if (loginItem.get() !== openAtLogin) throw appErrors.loginItemUnchanged()

      return getSettings()
    },
    async saveTelemetry({ enabled }) {
      await telemetry.setEnabled(enabled)

      return getSettings()
    },
    async savePillPosition({ pillPosition }) {
      await settings.update({ pillPosition })

      return getSettings()
    },
    async saveNotchLayout({ notchLayout }) {
      await settings.update({ notchLayout })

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
  }
}
