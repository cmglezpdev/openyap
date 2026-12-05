import { useState } from 'react'
import { toast } from 'sonner'
import { pillDock } from '@shared/settings'
import type { SettingsView } from '@shared/app-ipc'
import { ItemGroup } from '@/components/ui/item'
import { RadioGroup } from '@/components/ui/radio-group'
import { Switch } from '@/components/ui/switch'
import { PillDockOption, Saved, SettingsRow, SettingsSection } from '@/components/ui/settings'
import { useSettings } from '@/settings/settings-context'
import { useSaved } from './use-saved'

export function Pill({
  position,
  hideIdle,
}: {
  position: SettingsView['pillPosition']
  hideIdle: boolean
}) {
  const settings = useSettings()
  const [positionSaving, setPositionSaving] = useState(false)
  const [visibilityPending, setVisibilityPending] = useState<boolean | null>(null)
  const positionSaved = useSaved()
  const visibilitySaved = useSaved()

  async function savePosition(value: unknown) {
    const parsed = pillDock.safeParse(value)

    if (!parsed.success || parsed.data === position) return

    setPositionSaving(true)

    const reply = await settings.save(
      () => window.openyapApp.savePillPosition({ pillPosition: parsed.data }),
      'Could not save the pill position',
    )

    setPositionSaving(false)
    if (reply.ok) positionSaved.ping()
    else toast.error(reply.error)
  }

  async function saveVisibility(hideIdlePill: boolean) {
    setVisibilityPending(hideIdlePill)

    const reply = await settings.save(
      () => window.openyapApp.saveHideIdlePill({ hideIdlePill }),
      'Could not save the pill visibility',
    )

    setVisibilityPending(null)
    if (reply.ok) visibilitySaved.ping()
    else toast.error(reply.error)
  }

  return (
    <SettingsSection title="Pill">
      <ItemGroup>
        <SettingsRow
          title="Position"
          description={
            position === 'custom'
              ? 'The pill is at a custom spot. Choose a position to move it back.'
              : 'Place the pill along the bottom of your main screen.'
          }
          saved={<Saved visible={positionSaved.visible} />}
          control={
            <RadioGroup
              aria-label="Pill position"
              value={position === 'custom' ? null : position}
              disabled={positionSaving}
              onValueChange={(value) => {
                void savePosition(value)
              }}
              className="my-1.5 grid-cols-3 gap-3"
            >
              {pillDock.options.map((dock) => (
                <PillDockOption key={dock} dock={dock} />
              ))}
            </RadioGroup>
          }
        />
        <SettingsRow
          title="Hide when idle"
          description="Show the pill only while you dictate. It hides again after the text is pasted."
          saved={<Saved visible={visibilitySaved.visible} />}
          control={
            <Switch
              aria-label="Hide when idle"
              checked={visibilityPending ?? hideIdle}
              disabled={visibilityPending !== null}
              onCheckedChange={(value) => {
                void saveVisibility(value)
              }}
            />
          }
        />
      </ItemGroup>
    </SettingsSection>
  )
}
