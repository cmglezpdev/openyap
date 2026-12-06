import { useState } from 'react'
import { toast } from 'sonner'
import { pillDock, notchLayout } from '@shared/settings'
import type { SettingsView } from '@shared/app-ipc'
import { ItemGroup } from '@/components/ui/item'
import { RadioGroup } from '@/components/ui/radio-group'
import { Switch } from '@/components/ui/switch'
import { PillDockOption, Saved, SettingsRow, SettingsSection } from '@/components/ui/settings'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useSettings } from '@/settings/settings-context'
import { useSaved } from './use-saved'

export function Pill({
  position,
  hideIdle,
  layout,
}: {
  position: SettingsView['pillPosition']
  hideIdle: boolean
  layout: SettingsView['notchLayout']
}) {
  const settings = useSettings()
  const [positionSaving, setPositionSaving] = useState(false)
  const [visibilityPending, setVisibilityPending] = useState<boolean | null>(null)
  const positionSaved = useSaved()
  const layoutSaved = useSaved()
  const [layoutSaving, setLayoutSaving] = useState(false)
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

  async function saveLayout(value: unknown) {
    const parsed = notchLayout.safeParse(value)

    if (!parsed.success || parsed.data === layout) return

    setLayoutSaving(true)

    const reply = await settings.save(
      () => window.openyapApp.saveNotchLayout({ notchLayout: parsed.data }),
      'Could not save the notch layout',
    )

    setLayoutSaving(false)
    if (reply.ok) layoutSaved.ping()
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
              : position === 'notch'
                ? 'Merge the pill with the top of your main screen. It stays hidden when idle.'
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
              className="my-1.5 grid-cols-4 gap-3"
            >
              {pillDock.options.map((dock) => (
                <PillDockOption key={dock} dock={dock} />
              ))}
            </RadioGroup>
          }
        />
        {position === 'notch' ? (
          <SettingsRow
            title="Notch layout"
            description="Choose the width and where the waveform runs."
            saved={<Saved visible={layoutSaved.visible} />}
            control={
              <ToggleGroup
                variant="segmented"
                size="xs"
                aria-label="Notch layout"
                value={[layout]}
                disabled={layoutSaving}
                onValueChange={([value]) => {
                  void saveLayout(value)
                }}
              >
                <ToggleGroupItem value="corner">Corner</ToggleGroupItem>
                <ToggleGroupItem value="wide">Wide</ToggleGroupItem>
              </ToggleGroup>
            }
          />
        ) : (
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
        )}
      </ItemGroup>
    </SettingsSection>
  )
}
