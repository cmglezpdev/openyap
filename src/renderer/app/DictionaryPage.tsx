import { useEffect, useState } from 'react'
import { requests } from '@shared/app-ipc'
import { Button } from './components/ui/button'
import { Input } from './components/ui/input'

export function DictionaryPage() {
  const [words, setWords] = useState<string[]>([])
  const [word, setWord] = useState('')
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void window.openyapApp
      .getSettings()
      .then((reply) => {
        if (reply.ok) {
          setWords(reply.value.dictionary)
          setReady(true)
        } else setError(reply.error)
      })
      .catch(() => {
        setError('Could not load dictionary')
      })
  }, [])

  async function save(next: string[], added = false): Promise<void> {
    const parsed = requests.saveDictionary.input.safeParse({ dictionary: next })

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid word')

      return
    }

    const previous = words

    setWords(next)
    setBusy(true)
    setError('')

    try {
      const reply = await window.openyapApp.saveDictionary(parsed.data)

      if (!reply.ok) {
        setWords(previous)
        setError(reply.error)
      } else {
        setWords(reply.value.dictionary)
        if (added) setWord('')
      }
    } catch {
      setWords(previous)
      setError('Could not save dictionary')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="space-y-5 p-8">
      <h1 className="text-2xl font-semibold">Dictionary</h1>
      <p className="text-sm text-muted-foreground">
        Add names and words you use often to help the cleanup model spell them correctly.
      </p>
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
        <label className="grid flex-1 gap-2 text-sm">
          Word
          <Input
            value={word}
            onChange={(event) => {
              setWord(event.target.value)
            }}
          />
        </label>
        <Button type="submit" disabled={!ready || busy || !word.trim()}>
          Add word
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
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
    </main>
  )
}
