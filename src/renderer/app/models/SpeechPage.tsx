import { useSettings } from '@/settings-context'
import { ModelCard } from './ModelCard'

export function SpeechPage() {
  const { settings } = useSettings()

  if (!settings) return null

  return <ModelCard role="transcription" settings={settings} />
}
