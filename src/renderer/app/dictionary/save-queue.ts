import type { Dictionary } from '@shared/dictionary/dictionary'

type Result = { ok: true; dictionary: Dictionary } | { ok: false; error: string }

export type Change = (dictionary: Dictionary) => Dictionary

// Each failed edit is removed, then later edits are replayed on the last saved dictionary.
export function dictionaryQueue({
  initial,
  save,
  onError,
}: {
  initial: Dictionary
  save: (dictionary: Dictionary) => Promise<Result>
  onError: (error: string) => void
}) {
  let committed = initial
  let current = initial
  const pending: Change[] = []
  const listeners = new Set<() => void>()
  let saving = false

  const publish = () => {
    current = pending.reduce((dictionary, change) => change(dictionary), committed)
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

      if (result.ok) committed = result.dictionary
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
