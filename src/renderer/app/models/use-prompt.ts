import { useState } from 'react'
import { toast } from 'sonner'
import type { SettingsView } from '@shared/app-ipc'
import { defaultCleanupPrompt } from '@shared/settings'
import { useSettings } from '@/settings/settings-context'

export const maxPrompt = 20_000

/** The cleanup prompt and its unsaved edits. */
export function usePrompt(settings: SettingsView) {
  const { save } = useSettings()
  const saved = settings.cleanupPrompt
  const [draft, setDraft] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const text = draft ?? saved
  const set = (next: string) => setDraft(next === saved ? null : next)

  function replace(next: string, message: string) {
    set(next)
    // Undo may run after a save, so it cannot use the saved text of this render.
    toast(message, { action: { label: 'Undo', onClick: () => setDraft(text) } })
  }

  return {
    text,
    saved,
    dirty: text !== saved,
    busy,
    set,
    use: replace,
    discard() {
      replace(saved, 'Changes discarded')
    },
    reset() {
      if (text !== defaultCleanupPrompt)
        replace(defaultCleanupPrompt, 'The editor shows the default prompt')
    },
    async save(): Promise<void> {
      if (busy || text === saved || !text.trim()) return

      setBusy(true)

      const reply = await save(
        () => window.openyapApp.saveCleanupPrompt({ cleanupPrompt: text }),
        'Could not save the prompt',
      )

      setBusy(false)
      // Edits made while it saved stay.
      if (reply.ok) setDraft((current) => (current === text ? null : current))
      else toast.error(reply.error)
    },
  }
}

export type Prompt = ReturnType<typeof usePrompt>
