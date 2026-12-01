import { useSettings } from '@/settings-context'
import { HotkeyCard } from './HotkeyCard'
import { ProjectsCard } from './ProjectsCard'
import { AppearanceCard } from './AppearanceCard'
import { SoundCard } from './SoundCard'

export function SettingsPage() {
  const { settings } = useSettings()

  if (!settings) return null

  return (
    <div className="grid gap-5">
      <AppearanceCard value={settings.theme} />
      <HotkeyCard hotkeys={settings.hotkeys} />
      <SoundCard sound={settings.recordingSound} pauseMedia={settings.pauseMedia} />
      <ProjectsCard rules={settings.projectRules} />
    </div>
  )
}
