import { useState } from 'react'
import { requests } from '@shared/app-ipc'
import { defaultCleanupPrompt } from '@shared/settings'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useSettings } from '@/settings-context'

export function PromptEditor() {
  const settings = useSettings()
  const saved = settings.settings?.cleanupPrompt ?? null
  const [edited, setDraft] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const draft = edited ?? saved ?? ''

  async function save(): Promise<void> {
    const parsed = requests.saveCleanupPrompt.input.safeParse({ cleanupPrompt: draft })

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid prompt')

      return
    }

    setBusy(true)
    setError('')

    const reply = await settings.save(
      () => window.openyapApp.saveCleanupPrompt(parsed.data),
      'Could not save prompt',
    )

    if (reply.ok) setDraft(null)
    else setError(reply.error)

    setBusy(false)
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-2">
        <Label htmlFor="cleanup-prompt">Cleanup prompt</Label>
        <Textarea
          id="cleanup-prompt"
          className="min-h-64"
          value={draft}
          disabled={saved === null || busy}
          onChange={(event) => {
            setDraft(event.target.value)
          }}
        />
      </div>
      <div className="flex items-center gap-3">
        <Button
          disabled={saved === null || busy || !draft.trim() || draft === saved}
          onClick={() => {
            void save()
          }}
        >
          {busy ? 'Saving…' : 'Save'}
        </Button>
        <Button
          variant="secondary"
          disabled={saved === null || busy || draft === defaultCleanupPrompt}
          onClick={() => {
            setDraft(defaultCleanupPrompt)
          }}
        >
          Reset to default
        </Button>
        <span role="status" className="text-sm text-muted-foreground">
          {saved !== null && (draft !== saved ? 'Unsaved changes' : 'Saved')}
        </span>
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </div>
  )
}
