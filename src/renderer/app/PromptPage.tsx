import { useEffect, useState } from 'react'
import { requests } from '@shared/app-ipc'
import { defaultCleanupPrompt } from '@shared/settings'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

export function PromptPage() {
  const [saved, setSaved] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    void window.openyapApp
      .getSettings()
      .then((reply) => {
        if (reply.ok) {
          setSaved(reply.value.cleanupPrompt)
          setDraft(reply.value.cleanupPrompt)
        } else setError(reply.error)
      })
      .catch(() => {
        setError('Could not load prompt')
      })
  }, [])

  async function save(): Promise<void> {
    const parsed = requests.saveCleanupPrompt.input.safeParse({ cleanupPrompt: draft })

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid prompt')

      return
    }

    setBusy(true)
    setError('')

    try {
      const reply = await window.openyapApp.saveCleanupPrompt(parsed.data)

      if (reply.ok) {
        setSaved(reply.value.cleanupPrompt)
        setDraft(reply.value.cleanupPrompt)
      } else setError(reply.error)
    } catch {
      setError('Could not save prompt')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="space-y-5 px-6 pb-7 pt-2">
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
    </main>
  )
}
