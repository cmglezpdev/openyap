import { useState } from 'react'
import { toast } from 'sonner'
import type { AudioRetentionDays } from '@shared/history'
import { ItemGroup } from '@/components/ui/item'
import { Switch } from '@/components/ui/switch'
import { Saved, SettingsRow, SettingsSection } from '@/components/ui/settings'
import { useSettings } from '@/settings/settings-context'
import { AudioRetention } from './AudioRetention'
import { KeepCancelled } from './KeepCancelled'
import { useSaved } from './use-saved'

export function General({
  openAtLogin,
  audioRetentionDays,
  keepCancelled,
}: {
  openAtLogin: boolean
  audioRetentionDays: AudioRetentionDays
  keepCancelled: boolean
}) {
  const settings = useSettings()
  const [pending, setPending] = useState<boolean | null>(null)
  const saved = useSaved()

  async function saveOpenAtLogin(value: boolean) {
    setPending(value)

    const reply = await settings.save(
      () => window.openyapApp.saveOpenAtLogin({ openAtLogin: value }),
      'Could not save the login setting',
    )

    setPending(null)
    if (reply.ok) saved.ping()
    else toast.error(reply.error)
  }

  return (
    <SettingsSection title="General">
      <ItemGroup>
        <SettingsRow
          title="Open at login"
          description="Start OpenYap when you log in to your Mac."
          saved={<Saved visible={saved.visible} />}
          control={
            <Switch
              aria-label="Open at login"
              checked={pending ?? openAtLogin}
              disabled={pending !== null}
              onCheckedChange={(value) => {
                void saveOpenAtLogin(value)
              }}
            />
          }
        />
        <AudioRetention value={audioRetentionDays} />
        <KeepCancelled value={keepCancelled} />
      </ItemGroup>
    </SettingsSection>
  )
}
