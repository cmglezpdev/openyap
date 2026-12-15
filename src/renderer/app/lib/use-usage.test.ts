import { afterEach, expect, test, vi } from 'vitest'
import type { UsageEntry } from '@shared/usage'

function entry(id: number, createdAt: string, text = 'words'): UsageEntry {
  return {
    id,
    sessionId: null,
    kind: 'transcription',
    createdAt,
    provider: 'gateway',
    model: 'openai/whisper-1',
    text,
    elapsedMs: null,
    audioSeconds: null,
    inputTokens: null,
    outputTokens: null,
    costUsd: null,
    words: null,
    target: null,
  }
}

// Longer than the wait before a reload.
const settle = () => new Promise((resolve) => setTimeout(resolve, 50))

async function harness(stored: UsageEntry[]) {
  let changed: (entries: UsageEntry[] | null) => void = () => {}
  let visibilityChanged = () => {}
  const page = { hidden: false }

  const listUsage = vi.fn(async () => ({ ok: true as const, value: [...stored] }))

  vi.stubGlobal('window', {
    openyapApp: {
      listUsage,
      onUsageChanged(listener: typeof changed) {
        changed = listener

        return () => {}
      },
    },
  })

  vi.stubGlobal('document', {
    get hidden() {
      return page.hidden
    },
    addEventListener(_name: string, listener: () => void) {
      visibilityChanged = listener
    },
    removeEventListener() {},
  })

  vi.resetModules()

  const { usageStore } = await import('./use-usage')
  const notified = vi.fn()
  const stop = usageStore.subscribe(notified)

  await vi.waitFor(() => expect(usageStore.get().loaded).toBe(true))

  return {
    listUsage,
    notified,
    stop,
    ids: () => usageStore.get().entries.map((entry) => entry.id),
    text: (id: number) => usageStore.get().entries.find((entry) => entry.id === id)?.text,
    change: (entries: UsageEntry[] | null) => changed(entries),
    setHidden(hidden: boolean) {
      page.hidden = hidden
      visibilityChanged()
    },
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

test('a change while visible adds and replaces rows in list order without reading the list, and rows that did not change notify nobody', async () => {
  const h = await harness([entry(2, '2026-10-02T00:00:00Z'), entry(1, '2026-10-01T00:00:00Z')])

  h.change([entry(3, '2026-10-03T00:00:00Z'), entry(1, '2026-10-01T00:00:00Z', '')])
  h.change([entry(4, '2026-10-03T00:00:00Z')])

  expect(h.ids()).toEqual([4, 3, 2, 1])
  expect(h.text(1)).toBe('')
  h.notified.mockClear()
  h.change([entry(4, '2026-10-03T00:00:00Z'), entry(1, '2026-10-01T00:00:00Z', '')])
  expect(h.notified).not.toHaveBeenCalled()
  await settle()
  expect(h.listUsage).toHaveBeenCalledOnce()
  h.stop()
})

test('changes missed while hidden read the list once when the page shows again', async () => {
  const stored = [entry(1, '2026-10-01T00:00:00Z')]
  const h = await harness(stored)

  h.setHidden(true)
  stored.unshift(entry(2, '2026-10-02T00:00:00Z'))
  h.change([entry(2, '2026-10-02T00:00:00Z')])
  h.change(null)
  expect(h.ids()).toEqual([1])

  h.setHidden(false)
  await vi.waitFor(() => expect(h.ids()).toEqual([2, 1]))
  h.setHidden(true)
  h.setHidden(false)
  await settle()

  expect(h.listUsage).toHaveBeenCalledTimes(2)
  h.stop()
})
