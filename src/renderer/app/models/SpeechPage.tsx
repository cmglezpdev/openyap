import type { SettingsView } from '@shared/app-ipc'
import { useSettings } from '@/settings/settings-context'
import { ModelHero } from './ModelHero'
import { ModelPanel } from './ModelPanel'
import { useModelPage } from './use-model-page'

function Speech({ settings }: { settings: SettingsView }) {
  const { choose, saved: _, ...page } = useModelPage('transcription', settings)

  return (
    <div className="space-y-3">
      <ModelHero settings={settings} {...page} />
      <ModelPanel {...page} source={page.role.source} onChoose={choose} />
    </div>
  )
}

export function SpeechPage() {
  const { settings } = useSettings()

  return settings && <Speech settings={settings} />
}
