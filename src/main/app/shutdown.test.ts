import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import type { DeliveryTarget } from '@shared/delivery'
import { createDictation } from '@main/dictation/dictation'
import { shutDown } from './shutdown'
import { openDatabase } from '@main/storage/database'
import { createHistory, recordHistory } from '@main/storage/history'

const disposals: (() => void | Promise<void>)[] = []

afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  for (const dispose of disposals.splice(0).reverse()) await dispose()
})

async function pasting() {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-shutdown-'))

  disposals.push(() => rm(directory, { recursive: true, force: true }))

  const { db } = openDatabase(directory)

  disposals.push(() => {
    if (db.isOpen) db.close()
  })

  const paste = Promise.withResolvers<DeliveryTarget>()

  const dictation = createDictation({
    transcribe: async () => 'raw',
    clean: async () => 'Final.',
    deliver: () => paste.promise,
  })

  const offHistory = recordHistory(dictation, createHistory(db))

  dictation.start()
  dictation.stop('kept.webm')
  await vi.waitFor(() => expect(dictation.getState().sessions[0]?.state).toBe('delivering'))

  const reopened = () => {
    const { db: next } = openDatabase(directory)

    disposals.push(() => next.close())

    return createHistory(next).list(10).rows
  }

  return { dictation, db, paste, offHistory, reopened }
}

test('a paste in flight at quit is recorded as delivered before the database closes and the app quits', async () => {
  const h = await pasting()
  const order: string[] = []

  const done = shutDown({
    drain: [async () => {}, h.dictation.close],
    steps: [
      h.offHistory,
      () => {
        h.db.close()
      },
      async () => {
        order.push('flush')
      },
      () => {
        order.push('quit')
      },
    ],
    timeout: 3000,
  })

  await Promise.resolve()
  expect(h.db.isOpen).toBe(true)
  h.paste.resolve({ bundleId: 'test.app', appName: 'Test', windowTitle: null, project: null })
  await done
  expect(order).toEqual(['flush', 'quit'])
  expect(h.reopened()).toMatchObject([{ state: 'delivered', finalText: 'Final.' }])
})

test('a paste that hangs stops holding the quit after the timeout and is reported as interrupted next time', async () => {
  const h = await pasting()

  vi.useFakeTimers()

  const quit = vi.fn()

  const done = shutDown({
    drain: [h.dictation.close],
    steps: [
      h.offHistory,
      () => {
        h.db.close()
      },
      quit,
    ],
    timeout: 3000,
  })

  await vi.advanceTimersByTimeAsync(2999)
  expect(quit).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  await done
  expect(quit).toHaveBeenCalledOnce()
  vi.useRealTimers()
  expect(h.reopened()).toMatchObject([{ state: 'failed', step: 'delivering' }])
})

test('a step that fails never skips the paste in flight, the settings flush or the quit', async () => {
  const h = await pasting()

  vi.spyOn(console, 'error').mockImplementation(() => {})

  const flush = vi.fn(async () => {})
  const quit = vi.fn()

  const done = shutDown({
    drain: [
      async () => {
        throw new Error('media')
      },
      h.dictation.close,
    ],
    steps: [
      h.offHistory,
      () => {
        throw new Error('database')
      },
      flush,
      quit,
    ],
    timeout: 3000,
  })

  await Promise.resolve()
  expect(flush).not.toHaveBeenCalled()
  h.paste.resolve({ bundleId: 'test.app', appName: 'Test', windowTitle: null, project: null })
  await done
  expect(h.dictation.getState().sessions[0]?.state).toBe('delivered')
  expect(flush).toHaveBeenCalledOnce()
  expect(quit).toHaveBeenCalledOnce()
})
