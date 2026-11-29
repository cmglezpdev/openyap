import { afterEach, expect, test, vi } from 'vitest'
import { createDeliverer, clipboardRestoreDelayMs } from './deliverer'
import type { Clipboard } from './deliverer'
import { intents } from '../../shared/ipc'

const sessionId = intents.captureFailed.parse({ id: '00000000-0000-4000-8000-000000000001', error: 'test' }).id
const target = { bundleId: 'com.apple.TextEdit', appName: 'TextEdit', windowTitle: null, project: null }
afterEach(() => { vi.useRealTimers() })
function setup(initial: { type: string; data: string }[]) {
  vi.useFakeTimers()
  let items = initial
  const calls: string[] = []
  const clipboard: Clipboard<{ type: string; data: string }> = {
    async read() { calls.push('read'); return items },
    async write(value) { calls.push('restore'); items = value },
    async writeText(value) { calls.push('writeText'); items = [{ type: 'text/plain', data: value }] },
    async readText() { return items.find(item => item.type === 'text/plain')?.data ?? '' },
    clear() { calls.push('clear'); items = [] },
  }
  const paste = vi.fn(async () => { calls.push('paste'); expect(await clipboard.readText()).toBe('Dictation'); return target })
  return { clipboard, calls, paste, items: () => items, deliver: createDeliverer({ platform: { paste }, clipboard }) }
}
test.each([
  { initial: [{ type: 'text/plain', data: 'Marker' }] },
  { initial: [{ type: 'image/png', data: 'image bytes' }, { type: 'text/html', data: '<b>Formatted</b>' }] },
])('write, paste and restore the whole clipboard, including non-text formats: %j', async ({ initial }) => {
  const h = setup(initial)
  const result = h.deliver({ sessionId, finalText: 'Dictation' })
  await vi.advanceTimersByTimeAsync(clipboardRestoreDelayMs - 1)
  expect(h.calls).toEqual(['read', 'writeText', 'paste'])
  await vi.advanceTimersByTimeAsync(1)
  expect(await result).toEqual(target)
  expect(h.calls).toEqual(['read', 'writeText', 'paste', 'restore'])
  expect(h.items()).toEqual(initial)
})
test('a clipboard changed after paste is left alone', async () => {
  const h = setup([{ type: 'text/plain', data: 'Marker' }])
  const result = h.deliver({ sessionId, finalText: 'Dictation' })
  await vi.advanceTimersByTimeAsync(1)
  await h.clipboard.writeText('New user copy')
  await vi.advanceTimersByTimeAsync(clipboardRestoreDelayMs)
  await result
  expect(await h.clipboard.readText()).toBe('New user copy')
  expect(h.calls).not.toContain('restore')
})
test('a failed paste leaves text for manual paste and explains it', async () => {
  const h = setup([{ type: 'image/png', data: 'image bytes' }])
  h.paste.mockRejectedValueOnce(new Error('Accessibility denied'))
  await expect(h.deliver({ sessionId, finalText: 'Dictation' })).rejects.toThrow('Text is on the clipboard. Paste it by hand.')
  expect(await h.clipboard.readText()).toBe('Dictation')
  expect(h.calls).toEqual(['read', 'writeText'])
})
test('an initially empty clipboard is cleared after successful paste', async () => {
  const h = setup([])
  const result = h.deliver({ sessionId, finalText: 'Dictation' })
  await vi.advanceTimersByTimeAsync(clipboardRestoreDelayMs)
  await result
  expect(h.items()).toEqual([])
})
