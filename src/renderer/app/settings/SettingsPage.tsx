import type { Permissions } from '@/onboarding/use-permissions'
import { useSettings } from '@/settings/settings-context'
import { Appearance } from './Appearance'
import { General } from './General'
import { Pill } from './Pill'
import { Hotkeys } from './Hotkeys'
import { Microphone } from './Microphone'
import { Sound } from './Sound'
import { Projects } from './Projects'
import { About } from './About'

export function SettingsPage({ accessibility }: Pick<Permissions, 'accessibility'>) {
  const { settings } = useSettings()

  if (!settings) return null

  return (
    <div className="mt-2.5 grid gap-10">
      <General
        openAtLogin={settings.openAtLogin}
        audioRetentionDays={settings.audioRetentionDays}
        keepCancelled={settings.keepCancelled}
      />
      <Appearance value={settings.theme} />
      <Pill
        position={settings.pillPosition}
        hideIdle={settings.hideIdlePill}
        layout={settings.notchLayout}
      />
      <Hotkeys hotkeys={settings.hotkeys} accessibility={accessibility} />
      <Microphone microphone={settings.microphone} />
      <Sound sound={settings.recordingSound} pauseMedia={settings.pauseMedia} />
      <Projects rules={settings.projectRules} />
      <About telemetry={settings.telemetry} />
    </div>
  )
}
