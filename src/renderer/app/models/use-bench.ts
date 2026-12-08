import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { reducedMotion } from '@/lib/motion'
import type { RequestOutput } from '@shared/app-ipc'
import { defaultCleanupPrompt } from '@shared/cleanup/prompt'
import type { KeyRef } from '@shared/secrets/schema'
import type { CatalogModel } from './catalog'
import { promptSamples } from './samples'
import type { Prompt } from './use-prompt'

type Inputs = {
  id: number
  model: CatalogModel | null
  keyRef: KeyRef | null
  prompt: string
  text: string
}

export type Run = Inputs &
  ({ ok: true; value: RequestOutput<'testCleanup'> } | { ok: false; error: string })

/** The tests of a cleanup prompt. The last runs stay until the window reloads. */
export function useBench({
  prompt,
  model,
  keyRef,
  saving,
}: {
  prompt: Prompt
  model: CatalogModel | null
  keyRef: KeyRef | null
  /** The model is still being saved. A run then would use the previous one. */
  saving: boolean
}) {
  const [text, setText] = useState<string>(promptSamples[0].text)
  const [runs, setRuns] = useState<readonly Run[]>([])
  const [drafts, setDrafts] = useState<readonly string[]>([])
  const [shownId, setShownId] = useState<number | null>(null)
  const [againstId, setAgainstId] = useState<number | null>(null)
  const [running, setRunning] = useState<Inputs | null>(null)
  const result = useRef<HTMLDivElement>(null)
  const next = useRef(1)
  const busy = useRef(false)
  const shown = runs.find((run) => run.id === shownId) ?? null
  const against = runs.find((run) => run.id === againstId && run.id !== shownId)

  async function run(): Promise<void> {
    if (busy.current || saving || !text.trim() || !prompt.text.trim()) return

    const inputs: Inputs = {
      id: next.current++,
      model,
      keyRef,
      prompt: prompt.text,
      text: text.trim(),
    }

    busy.current = true
    setRunning(inputs)
    if (!drafts.includes(inputs.prompt)) setDrafts([...drafts, inputs.prompt])

    const reply = await window.openyapApp
      .testCleanup({ text: inputs.text, prompt: inputs.prompt })
      .catch(() => ({ ok: false as const, error: 'Could not run the test' }))

    busy.current = false

    flushSync(() => {
      setRunning(null)
      setRuns((now) => [{ ...inputs, ...reply }, ...now].slice(0, 5))
      setShownId(inputs.id)
    })

    result.current?.scrollIntoView({
      block: 'nearest',
      behavior: reducedMotion() ? 'auto' : 'smooth',
    })
  }

  return {
    result,
    text,
    setText,
    runs,
    running,
    shown,
    /** The run that the shown one is compared with. Null for the text itself. */
    against: against?.ok ? against : null,
    show: setShownId,
    compare: setAgainstId,
    run,
    canRun: !running && !saving && Boolean(text.trim()) && Boolean(prompt.text.trim()),
    /** Why the shown run no longer matches what a new run would use. */
    stale(of: Run): string | null {
      if (of.prompt !== prompt.text) return 'The prompt changed'
      if (of.model?.id !== model?.id) return 'The model changed'
      if (of.text !== text.trim()) return 'The text changed'
      if (of.keyRef !== keyRef) return 'The key changed'

      return null
    },
    promptName(of: string): string {
      if (of === prompt.saved) return 'Saved prompt'
      if (of === defaultCleanupPrompt) return 'Default prompt'

      const at = drafts
        .filter((draft) => draft !== prompt.saved && draft !== defaultCleanupPrompt)
        .indexOf(of)

      return at < 0 ? 'Draft' : `Draft ${at + 1}`
    },
  }
}

export type Bench = ReturnType<typeof useBench>
