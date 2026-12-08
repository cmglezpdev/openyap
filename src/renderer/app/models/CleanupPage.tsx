import { Dictionary } from '@shared/dictionary/dictionary'
import { useState } from 'react'
import { Boxes, FlaskConical } from 'lucide-react'
import type { SettingsView } from '@shared/app-ipc'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useSettings } from '@/settings/settings-context'
import { ModelHero } from './ModelHero'
import { ModelPanel } from './ModelPanel'
import { PromptEditor } from './PromptEditor'
import { TestBench } from './TestBench'
import { useBench } from './use-bench'
import { useModelPage } from './use-model-page'
import { usePrompt } from './use-prompt'

function Cleanup({ settings }: { settings: SettingsView }) {
  const { choose, saved, ...page } = useModelPage('cleanup', settings)
  const prompt = usePrompt(settings)

  const bench = useBench({
    prompt,
    model: saved,
    keyRef: page.role.config?.keyRef ?? null,
    saving: page.role.saving,
  })

  const [tab, setTab] = useState('model')

  return (
    <div className="space-y-3.5">
      <ModelHero settings={settings} {...page} />
      <Tabs value={tab} onValueChange={(next: string) => setTab(next)}>
        <TabsList variant="segmented" aria-label="Cleanup">
          <TabsTrigger value="model">
            <Boxes />
            Model
          </TabsTrigger>
          <TabsTrigger value="prompt">
            <FlaskConical />
            Prompt and test
          </TabsTrigger>
        </TabsList>
        <TabsContent value="model" className="mt-3">
          <ModelPanel {...page} source={page.role.source} onChoose={choose} />
        </TabsContent>
        <TabsContent value="prompt" className="mt-3.5">
          <div
            className="grid gap-6.5"
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                event.preventDefault()
                void bench.run()
              }
            }}
          >
            <PromptEditor prompt={prompt} />
            <TestBench
              bench={bench}
              prompt={prompt}
              model={saved}
              speechModel={settings.models.transcription?.model ?? null}
              dictionaryWords={Dictionary.of(settings.dictionary).words.length}
            />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}

export function CleanupPage() {
  const { settings } = useSettings()

  return settings && <Cleanup settings={settings} />
}
