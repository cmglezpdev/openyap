import type { DictionarySection } from '@shared/dictionary'

type Result = { ok: true; words: DictionarySection[] } | { ok: false; error: string }

export type Change = (words: readonly DictionarySection[]) => DictionarySection[]

// Each failed edit is removed, then later edits are replayed on the last saved list.
export function dictionaryQueue({
  initial,
  save,
  onError,
}: {
  initial: DictionarySection[]
  save: (words: DictionarySection[]) => Promise<Result>
  onError: (error: string) => void
}) {
  let committed = initial
  let current = initial
  const pending: Change[] = []
  const listeners = new Set<() => void>()
  let saving = false

  const publish = () => {
    current = pending.reduce((words, change) => change(words), committed)
    for (const listener of listeners) listener()
  }

  async function drain() {
    if (saving) return

    saving = true

    while (pending.length) {
      const change = pending[0]

      if (!change) break

      let result: Result

      try {
        result = await save(change(committed))
      } catch {
        result = { ok: false, error: 'Could not save dictionary' }
      }

      if (result.ok) committed = result.words
      else onError(result.error)

      pending.shift()
      publish()
    }

    saving = false
  }

  return {
    getSnapshot: () => current,
    subscribe(listener: () => void) {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },
    change(change: Change) {
      pending.push(change)
      publish()
      void drain()
    },
  }
}
