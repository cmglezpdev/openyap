import { useSettings } from '@/settings-context'
import { ModelCard } from './ModelCard'
import { PromptEditor } from './PromptEditor'

export function CleanupPage() {
  const { settings } = useSettings()

  if (!settings) return null

  return (
    <div className="space-y-5">
      <ModelCard role="cleanup" settings={settings} />
      <PromptEditor />
    </div>
  )
}
