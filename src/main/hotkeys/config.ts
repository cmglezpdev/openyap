import type { Hotkeys } from '@shared/hotkeys'
import type { Platform } from '@main/platform/platform'
import type { SettingsStore } from '@main/storage/settings'

// The helper gets the saved hotkeys, or null while the settings recorder listens so the tap does not eat the keys being recorded.
export function createHotkeyConfig({
  settings,
  platform,
}: {
  settings: Pick<SettingsStore, 'get' | 'subscribe'>
  platform: Pick<Platform, 'setHotkeys'>
}) {
  let recording = false
  let suspended = false
  let sent: string | undefined

  function apply(): void {
    const hotkeys: Hotkeys | null = suspended
      ? null
      : { ...settings.get().hotkeys, cancel: recording ? settings.get().hotkeys.cancel : null }

    const next = JSON.stringify(hotkeys)

    if (next === sent) return

    sent = next
    platform.setHotkeys(hotkeys)
  }

  apply()

  const off = settings.subscribe(apply)

  return {
    setRecording(value: boolean): void {
      recording = value
      apply()
    },
    suspend(value: boolean): void {
      suspended = value
      apply()
    },
    dispose: off,
  }
}
