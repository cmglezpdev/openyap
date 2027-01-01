import { useState } from 'react'
import { toast } from 'sonner'
import { Switch } from '@/components/ui/switch'
import { Saved, SettingsRow } from '@/components/ui/settings'
import { useSettings } from '@/settings/settings-context'
import { useSaved } from './use-saved'

export function KeepCancelled({ value }: { value: boolean }) {
  const settings = useSettings()
  const [pending, setPending] = useState<boolean | null>(null)
  const saved = useSaved()

  async function save(next: boolean) {
    setPending(next)

    const reply = await settings.save(
      () => window.openyapApp.saveKeepCancelled({ keepCancelled: next }),
      'Could not save the cancelled dictations setting',
    )

    setPending(null)
    if (reply.ok) saved.ping()
    else toast.error(reply.error)
  }

  return (
    <SettingsRow
      title="Save cancelled dictations"
      description="Keep the audio when you cancel a dictation, so you can transcribe it later from History."
      saved={<Saved visible={saved.visible} />}
      control={
        <Switch
          aria-label="Save cancelled dictations"
          checked={pending ?? value}
          disabled={pending !== null}
          onCheckedChange={(next) => {
            void save(next)
          }}
        />
      }
    />
  )
}
