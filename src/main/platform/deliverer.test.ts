import { readFileSync } from 'node:fs'
import { afterEach, expect, test, vi } from 'vitest'
import { createDeliverer, clipboardRestoreDelayMs, pasteMarker } from './deliverer'
import type { Clipboard } from './deliverer'
import { intents } from '@shared/ipc'

const sessionId = intents.captureFailed.parse({
  id: '00000000-0000-4000-8000-000000000001',
  error: 'test',
}).id

const target = {
  bundleId: 'com.apple.TextEdit',
  appName: 'TextEdit',
  windowTitle: null,
  project: null,
}

afterEach(() => {
  vi.useRealTimers()
})

function setup(initial: { type: string; data: string }[]) {
  vi.useFakeTimers()

  let items = initial
  const calls: string[] = []

  const clipboard: Clipboard<{ type: string; data: string }> = {
    async read() {
      calls.push('read')

      return items
    },
    async write(value) {
      calls.push('restore')
      items = value
    },
    async writeText(value) {
      calls.push('writeText')
      items = [{ type: 'text/plain', data: value }]
    },
    async readText() {
      return items.find((item) => item.type === 'text/plain')?.data ?? ''
    },
    async has(type) {
      return items.some((item) => item.type === type)
    },
    clear() {
      calls.push('clear')
      items = []
    },
  }

  const helperWrite = (text: string) => {
    items = [
      { type: 'text/plain', data: text },
      { type: pasteMarker, data: '' },
    ]
  }

  // Like the helper: owns the clipboard write, then replies once the target reads it.
  const paste = vi.fn(async (text: string) => {
    calls.push(`paste ${text}`)
    helperWrite(text)

    return { target, read: true }
  })

  const settle = vi.fn(async () => {
    calls.push('settle')
  })

  return {
    clipboard,
    calls,
    paste,
    settle,
    helperWrite,
    items: () => items,
    deliver: createDeliverer({ platform: { paste, settle }, clipboard }),
  }
}

test.each([
  { initial: [{ type: 'text/plain', data: 'Marker' }] },
  {
    initial: [
      { type: 'image/png', data: 'image bytes' },
      { type: 'text/html', data: '<b>Formatted</b>' },
    ],
  },
])(
  'paste the text through the platform and restore the whole clipboard after it is read: %j',
  async ({ initial }) => {
    const h = setup(initial)
    const result = h.deliver({ sessionId, finalText: 'Dictation' })

    await vi.advanceTimersByTimeAsync(clipboardRestoreDelayMs - 1)
    expect(h.calls).toEqual(['settle', 'read', 'paste Dictation'])
    await vi.advanceTimersByTimeAsync(1)
    expect(await result).toEqual(target)
    expect(h.calls).toEqual(['settle', 'read', 'paste Dictation', 'restore'])
    expect(h.items()).toEqual(initial)
  },
)

test('restore waits for the paste reply, however late the target reads', async () => {
  const h = setup([{ type: 'text/plain', data: 'Marker' }])
  let read: (value: { target: typeof target; read: boolean }) => void = () => {}

  h.paste.mockImplementationOnce(async (text) => {
    h.calls.push(`paste ${text}`)
    h.helperWrite(text)

    return new Promise((resolve) => {
      read = resolve
    })
  })

  const result = h.deliver({ sessionId, finalText: 'Dictation' })

  await vi.advanceTimersByTimeAsync(5000)
  expect(await h.clipboard.readText()).toBe('Dictation')
  expect(h.calls).not.toContain('restore')
  read({ target, read: true })
  await vi.advanceTimersByTimeAsync(clipboardRestoreDelayMs)
  expect(await result).toEqual(target)
  expect(await h.clipboard.readText()).toBe('Marker')
})

test('a target that never read the dictation keeps it on the clipboard', async () => {
  const h = setup([{ type: 'text/plain', data: 'Marker' }])

  h.paste.mockImplementationOnce(async (text) => {
    await h.clipboard.writeText(text)

    return { target, read: false }
  })

  expect(await h.deliver({ sessionId, finalText: 'Dictation' })).toEqual(target)
  await vi.advanceTimersByTimeAsync(clipboardRestoreDelayMs * 10)
  expect(await h.clipboard.readText()).toBe('Dictation')
  expect(h.calls).not.toContain('restore')
})

test('an unread dictation holds the next delivery off the clipboard until the platform settles', async () => {
  const h = setup([{ type: 'text/plain', data: 'Marker' }])

  h.paste.mockImplementationOnce(async (text) => {
    await h.clipboard.writeText(text)

    return { target, read: false }
  })

  await h.deliver({ sessionId, finalText: 'First' })

  let settled = (): void => {}

  h.settle.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        settled = resolve
      }),
  )

  h.calls.length = 0

  const second = h.deliver({ sessionId, finalText: 'Second' })

  await vi.advanceTimersByTimeAsync(5000)
  expect(h.calls).toEqual([])
  expect(await h.clipboard.readText()).toBe('First')
  settled()
  await vi.advanceTimersByTimeAsync(clipboardRestoreDelayMs)
  await second
  expect(h.calls).toEqual(['read', 'paste Second', 'restore'])
})

test('the next read paste after an unread one restores the clipboard from before both', async () => {
  const initial = [{ type: 'text/plain', data: 'Marker' }]
  const h = setup(initial)

  h.paste.mockImplementationOnce(async (text) => {
    await h.clipboard.writeText(text)

    return { target, read: false }
  })

  await h.deliver({ sessionId, finalText: 'First' })

  const second = h.deliver({ sessionId, finalText: 'Second' })

  await vi.advanceTimersByTimeAsync(clipboardRestoreDelayMs)
  await second
  expect(h.items()).toEqual(initial)
})

test('a copy made after an unread paste is what the next read paste restores', async () => {
  const h = setup([{ type: 'text/plain', data: 'Marker' }])

  h.paste.mockImplementationOnce(async (text) => {
    await h.clipboard.writeText(text)

    return { target, read: false }
  })

  await h.deliver({ sessionId, finalText: 'First' })
  await h.clipboard.writeText('New user copy')

  const second = h.deliver({ sessionId, finalText: 'Second' })

  await vi.advanceTimersByTimeAsync(clipboardRestoreDelayMs)
  await second
  expect(await h.clipboard.readText()).toBe('New user copy')
})

test('a failed paste after an unread one keeps the clipboard from before both', async () => {
  const initial = [{ type: 'text/plain', data: 'Marker' }]
  const h = setup(initial)

  h.paste.mockImplementationOnce(async (text) => {
    await h.clipboard.writeText(text)

    return { target, read: false }
  })

  await h.deliver({ sessionId, finalText: 'First' })

  h.paste.mockRejectedValueOnce(new Error('Accessibility denied'))
  await expect(h.deliver({ sessionId, finalText: 'Second' })).rejects.toThrow()

  const third = h.deliver({ sessionId, finalText: 'Third' })

  await vi.advanceTimersByTimeAsync(clipboardRestoreDelayMs)
  await third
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

test('a paste that fails before the helper writes leaves the text for manual paste and explains it', async () => {
  const h = setup([{ type: 'image/png', data: 'image bytes' }])

  h.paste.mockRejectedValueOnce(new Error('Accessibility denied'))

  await expect(h.deliver({ sessionId, finalText: 'Dictation' })).rejects.toThrow(
    'Accessibility denied. Text is on the clipboard. Paste it by hand.',
  )

  expect(await h.clipboard.readText()).toBe('Dictation')
  expect(h.calls).toEqual(['settle', 'read', 'writeText'])
})

test('an initially empty clipboard is cleared after successful paste', async () => {
  const h = setup([])
  const result = h.deliver({ sessionId, finalText: 'Dictation' })

  await vi.advanceTimersByTimeAsync(clipboardRestoreDelayMs)
  await result
  expect(h.items()).toEqual([])
})

test('a dictation becoming ready during replay waits for clipboard restoration', async () => {
  const initial = [{ type: 'text/plain', data: 'Marker' }]
  const h = setup(initial)
  const replay = h.deliver({ sessionId, finalText: 'Replay' })
  const dictation = h.deliver({ sessionId, finalText: 'New dictation' })

  await vi.advanceTimersByTimeAsync(clipboardRestoreDelayMs - 1)
  expect(h.paste.mock.calls).toEqual([['Replay']])
  await vi.advanceTimersByTimeAsync(1)
  expect(await replay).toEqual(target)

  expect(h.calls).toEqual([
    'settle',
    'read',
    'paste Replay',
    'restore',
    'settle',
    'read',
    'paste New dictation',
  ])

  await vi.advanceTimersByTimeAsync(clipboardRestoreDelayMs)
  await dictation
  expect(h.items()).toEqual(initial)
})

test('a rich copy with the same text made after paste is left alone', async () => {
  const h = setup([{ type: 'text/plain', data: 'Marker' }])

  const rich = [
    { type: 'text/plain', data: 'Dictation' },
    { type: 'text/html', data: '<b>Dictation</b>' },
  ]

  const result = h.deliver({ sessionId, finalText: 'Dictation' })

  await vi.advanceTimersByTimeAsync(1)
  await h.clipboard.write(rich)

  h.calls.length = 0
  await vi.advanceTimersByTimeAsync(clipboardRestoreDelayMs)
  await result
  expect(h.items()).toEqual(rich)
  expect(h.calls).not.toContain('restore')
})

test('a transient copy from another app made after paste is left alone', async () => {
  const h = setup([{ type: 'text/plain', data: 'Marker' }])

  const other = [
    { type: 'text/plain', data: 'Password' },
    { type: pasteMarker, data: '' },
  ]

  const result = h.deliver({ sessionId, finalText: 'Dictation' })

  await vi.advanceTimersByTimeAsync(1)
  await h.clipboard.write(other)

  h.calls.length = 0
  await vi.advanceTimersByTimeAsync(clipboardRestoreDelayMs)
  await result
  expect(h.items()).toEqual(other)
  expect(h.calls).not.toContain('restore')
})

test('the helper waits as long as the deliverer after a target reads a paste', () => {
  const helper = readFileSync('native/macos-helper/Sources/OpenYapHelper/main.swift', 'utf8')
  const margin = /readMargin: TimeInterval = ([\d.]+)/.exec(helper)?.[1]

  expect(Number(margin) * 1000).toBe(clipboardRestoreDelayMs)
})
