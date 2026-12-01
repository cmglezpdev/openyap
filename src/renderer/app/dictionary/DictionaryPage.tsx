import { useState } from 'react'
import { requests } from '@shared/app-ipc'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useSettings } from '@/settings-context'

export function DictionaryPage() {
  const settings = useSettings()
  const [draft, setDraft] = useState<string[] | null>(null)
  const [word, setWord] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const ready = settings.settings !== null
  const words = draft ?? settings.settings?.dictionary ?? []

  async function save(next: string[], added = false): Promise<void> {
    const parsed = requests.saveDictionary.input.safeParse({ dictionary: next })

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid word')

      return
    }

    setDraft(next)
    setBusy(true)
    setError('')

    const reply = await settings.save(
      () => window.openyapApp.saveDictionary(parsed.data),
      'Could not save dictionary',
    )

    if (!reply.ok) setError(reply.error)
    else if (added) setWord('')

    setDraft(null)
    setBusy(false)
  }

  return (
    <div className="space-y-5 pt-1">
      <form
        className="flex max-w-lg items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (busy || !ready || !word.trim()) return
          if (words.includes(word.trim())) {
            setError('This word is already in your dictionary')

            return
          }

          void save([...words, word.trim()], true)
        }}
      >
        <div className="grid flex-1 gap-2">
          <Label htmlFor="dictionary-word">Word</Label>
          <Input
            id="dictionary-word"
            value={word}
            onChange={(event) => {
              setWord(event.target.value)
            }}
          />
        </div>
        <Button type="submit" disabled={!ready || busy || !word.trim()}>
          Add word
        </Button>
      </form>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {ready && !words.length && (
        <p className="text-sm text-muted-foreground">Your dictionary is empty.</p>
      )}
      <ul className="max-w-lg divide-y">
        {words.map((value) => (
          <li key={value} className="flex items-center justify-between gap-4 py-2">
            <span className="min-w-0 break-words text-sm">{value}</span>
            <Button
              variant="ghost"
              disabled={busy}
              aria-label={`Remove ${value}`}
              onClick={() => {
                void save(words.filter((item) => item !== value))
              }}
            >
              Remove
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}
