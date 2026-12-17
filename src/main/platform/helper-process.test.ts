import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { expect, test, vi } from 'vitest'
import { defaultHotkeys } from '@shared/hotkeys'
import { crashBudgetResetMs, createHelperProcess } from './helper-process'

const target = {
  bundleId: 'com.apple.TextEdit',
  appName: 'TextEdit',
  windowTitle: 'Untitled',
  documentUrl: null,
}

function fake() {
  const events = new EventEmitter()

  const child = Object.assign(events, {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    kill: vi.fn(() => true),
  })

  const writes: string[] = []

  child.stdin.on('data', (chunk) => {
    writes.push(String(chunk))
  })

  return {
    child,
    writes,
    reply(id: number, result = target, read = true) {
      child.stdout.write(JSON.stringify({ id, ok: true, read, result }) + '\n')
    },
    exit(code: number) {
      events.emit('exit', code, null)
    },
  }
}

test('a warm helper pastes the text and matches replies by id in either order', async () => {
  const process = fake()
  const spawn = vi.fn(() => process.child)
  const helper = createHelperProcess({ spawn })

  expect(spawn).toHaveBeenCalledTimes(1)

  const first = helper.paste('One')
  const second = helper.paste('Two')

  expect(process.writes.map((line) => JSON.parse(line))).toEqual([
    { id: 1, command: 'paste', text: 'One' },
    { id: 2, command: 'paste', text: 'Two' },
  ])

  process.reply(2, { ...target, windowTitle: 'Second' }, false)
  process.reply(1)
  expect(await first).toEqual({ result: target, read: true })
  expect(await second).toEqual({ result: { ...target, windowTitle: 'Second' }, read: false })
  helper.dispose()
})

test('settle resolves on its own reply and a mismatched reply fails the helper', async () => {
  const process = fake()
  const helper = createHelperProcess({ spawn: () => process.child })
  const settled = helper.settle()

  expect(process.writes.map((line) => JSON.parse(line))).toEqual([{ id: 1, command: 'settle' }])
  process.child.stdout.write(JSON.stringify({ id: 1, ok: true }) + '\n')
  await expect(settled).resolves.toBeUndefined()

  const pasted = helper.paste('One')

  process.child.stdout.write(JSON.stringify({ id: 2, ok: true }) + '\n')

  await expect(pasted).rejects.toThrow(
    'Malformed helper reply: Reply 2 does not match its paste request',
  )

  helper.dispose()
})

test('one crash restarts and resends a paste the helper never received, and a successful reply resets the budget', async () => {
  const children = [fake(), fake(), fake()]

  const spawn = vi.fn(() => {
    const child = children[spawn.mock.calls.length - 1]

    if (!child) throw new Error('Too many spawns')

    return child.child
  })

  const helper = createHelperProcess({ spawn })

  children[0]?.child.stdin.destroy()

  const first = helper.paste('Dictation')

  await new Promise((resolve) => setImmediate(resolve))
  children[0]?.exit(1)

  expect(children[1]?.writes.map((line) => JSON.parse(line))).toEqual([
    { id: 1, command: 'paste', text: 'Dictation' },
  ])

  children[1]?.reply(1)
  expect((await first).result).toEqual(target)

  const second = helper.settle()

  children[1]?.exit(2)
  children[2]?.child.stdout.write(JSON.stringify({ id: 2, ok: true }) + '\n')
  await expect(second).resolves.toBeUndefined()
  helper.dispose()
})

test('a helper that dies after it received a paste does not paste it again', async () => {
  const children = [fake(), fake()]
  let index = 0

  const spawn = vi.fn(() => {
    const child = children[index++]

    if (!child) throw new Error('Too many spawns')

    return child.child
  })

  const helper = createHelperProcess({ spawn })
  const pasted = helper.paste('Dictation')

  await new Promise((resolve) => setImmediate(resolve))
  children[0]?.exit(1)

  await expect(pasted).rejects.toThrow('Helper exited with code 1')
  expect(children[1]?.writes ?? []).toEqual([])
  helper.dispose()
})

test('a second crash rejects with the exit and the next paste starts a fresh helper', async () => {
  const children = [fake(), fake(), fake()]
  let index = 0

  const spawn = vi.fn(() => {
    const child = children[index++]

    if (!child) throw new Error('Too many spawns')

    return child.child
  })

  const helper = createHelperProcess({ spawn })
  const result = helper.settle()
  const rejected = expect(result).rejects.toThrow('Helper exited with code 23')

  children[0]?.exit(1)
  children[1]?.exit(23)
  await rejected
  expect(spawn).toHaveBeenCalledTimes(2)

  const next = helper.paste('Dictation')

  children[2]?.reply(2)
  expect((await next).result).toEqual(target)
  helper.dispose()
})

test.each([
  'not-json',
  '{"id":1,"ok":true,"read":true,"result":{}}',
  `{"id":1,"ok":true,"result":${JSON.stringify(target)}}`,
])('a malformed reply rejects pending requests: %s', async (line) => {
  const process = fake()
  const helper = createHelperProcess({ spawn: () => process.child })
  const result = helper.paste('Dictation')
  const rejected = expect(result).rejects.toThrow('Malformed helper reply')

  process.child.stdout.emit('data', Buffer.from(line + '\n'))
  await rejected
  helper.dispose()
})

test('a denied paste rejects without restarting the helper', async () => {
  const process = fake()
  const spawn = vi.fn(() => process.child)
  const helper = createHelperProcess({ spawn })
  const result = helper.paste('Dictation')

  process.child.stdout.emit(
    'data',
    Buffer.from(
      JSON.stringify({
        id: 1,
        ok: false,
        error: { code: 'accessibility-denied', message: 'Denied' },
      }) + '\n',
    ),
  )

  await expect(result).rejects.toThrow('accessibility-denied: Denied')
  expect(spawn).toHaveBeenCalledTimes(1)
  helper.dispose()
})

const hotkeyLine = (action: string, phase: string, at: number) =>
  JSON.stringify({ event: 'hotkey', action, phase, at }) + '\n'

const sent = (process: ReturnType<typeof fake>) => process.writes.map((line) => JSON.parse(line))

test('hotkey events reach every listener, and an unsubscribed listener hears nothing', () => {
  const process = fake()
  const helper = createHelperProcess({ spawn: () => process.child })
  const first = vi.fn()
  const second = vi.fn()
  const off = helper.onHotkey(first)

  helper.onHotkey(second)
  process.child.stdout.write(hotkeyLine('toggle', 'down', 1234.5))
  off()
  process.child.stdout.write(hotkeyLine('hold', 'cancel', 1300))

  return vi
    .waitFor(() => {
      expect(second).toHaveBeenCalledTimes(2)
    })
    .then(() => {
      expect(first.mock.calls).toEqual([[{ action: 'toggle', phase: 'down', at: 1234.5 }]])
      expect(second.mock.calls[1]).toEqual([{ action: 'hold', phase: 'cancel', at: 1300 }])
      helper.dispose()
    })
})

test('a hotkey event is not a reply and does not disturb a pending paste', async () => {
  const process = fake()
  const helper = createHelperProcess({ spawn: () => process.child })
  const paste = helper.paste('One')

  process.child.stdout.write(hotkeyLine('toggle', 'up', 5))
  process.reply(1)
  expect(await paste).toEqual({ result: target, read: true })
  helper.dispose()
})

test('a malformed hotkey event fails the helper like a malformed reply', async () => {
  const process = fake()
  const helper = createHelperProcess({ spawn: () => process.child })
  const paste = expect(helper.paste('One')).rejects.toThrow('Malformed helper reply')

  process.child.stdout.write(
    JSON.stringify({ event: 'hotkey', action: 'toggle', phase: 'sideways', at: 1 }) + '\n',
  )

  await paste
  helper.dispose()
})

test('the desired hotkeys are sent to a running helper, replaced, and turned off with null', () => {
  const process = fake()
  const helper = createHelperProcess({ spawn: () => process.child })

  expect(sent(process)).toEqual([])
  helper.setHotkeys(defaultHotkeys)
  helper.setHotkeys(null)

  expect(sent(process)).toEqual([
    { id: 1, command: 'hotkeys', hotkeys: defaultHotkeys },
    { id: 2, command: 'hotkeys', hotkeys: null },
  ])

  helper.dispose()
})

test('a crash with nothing pending restarts the helper and restores the hotkeys', () => {
  const children = [fake(), fake(), fake()]
  let index = 0

  const helper = createHelperProcess({
    spawn: () => {
      const child = children[index++]

      if (!child) throw new Error('Too many spawns')

      return child.child
    },
  })

  helper.setHotkeys(defaultHotkeys)
  children[0]?.exit(1)
  expect(index).toBe(2)

  expect(sent(children[1] as ReturnType<typeof fake>)).toEqual([
    { id: 2, command: 'hotkeys', hotkeys: defaultHotkeys },
  ])

  helper.dispose()
})

test('without hotkeys an idle crash does not restart the helper', () => {
  const children = [fake(), fake()]
  let index = 0
  const helper = createHelperProcess({ spawn: () => children[index++]?.child as never })

  children[0]?.exit(1)
  expect(index).toBe(1)
  helper.dispose()
})

test('a helper that dies right after acknowledging the hotkeys is not restarted in a loop', () => {
  const children = [fake(), fake(), fake()]
  let index = 0

  const spawn = vi.fn(() => {
    const child = children[index++]

    if (!child) throw new Error('Too many spawns')

    return child.child
  })

  const helper = createHelperProcess({ spawn })

  helper.setHotkeys(defaultHotkeys)
  children[0]?.exit(1)
  children[1]?.child.stdout.write(JSON.stringify({ id: 2, ok: true }) + '\n')
  children[1]?.exit(1)
  expect(spawn).toHaveBeenCalledTimes(2)
  helper.dispose()
})

test('a helper that ran for ten seconds before it died earns another restart', () => {
  let clock = 0
  const children = [fake(), fake(), fake()]
  let index = 0

  const spawn = vi.fn(() => {
    const child = children[index++]

    if (!child) throw new Error('Too many spawns')

    return child.child
  })

  const helper = createHelperProcess({ spawn, now: () => clock })

  helper.setHotkeys(defaultHotkeys)
  children[0]?.exit(1)
  clock = crashBudgetResetMs
  children[1]?.exit(1)
  expect(spawn).toHaveBeenCalledTimes(3)
  children[2]?.exit(1)
  expect(spawn).toHaveBeenCalledTimes(3)
  helper.dispose()
})

test('a rejected hotkeys config fails the helper', async () => {
  const process = fake()
  const helper = createHelperProcess({ spawn: () => process.child })

  const paste = expect(helper.paste('One')).rejects.toThrow(
    'Hotkeys rejected: bad-request: Invalid hotkeys',
  )

  helper.setHotkeys(defaultHotkeys)

  process.child.stdout.write(
    JSON.stringify({
      id: 2,
      ok: false,
      error: { code: 'bad-request', message: 'Invalid hotkeys' },
    }) + '\n',
  )

  await paste
  helper.dispose()
})

test('a helper that dies during a hold cancels the hold before it restarts', () => {
  const children = [fake(), fake()]
  let index = 0
  const helper = createHelperProcess({ spawn: () => children[index++]?.child as never })

  helper.setHotkeys(defaultHotkeys)

  const heard = vi.fn()

  helper.onHotkey(heard)
  children[0]?.child.stdout.write(hotkeyLine('hold', 'down', 10))
  children[0]?.child.stdout.write(hotkeyLine('toggle', 'down', 20))
  children[0]?.child.stdout.write(hotkeyLine('toggle', 'up', 30))

  return vi
    .waitFor(() => {
      expect(heard).toHaveBeenCalledTimes(3)
    })
    .then(() => {
      children[0]?.exit(1)

      expect(heard.mock.calls.slice(3).map(([event]) => `${event.action}:${event.phase}`)).toEqual([
        'hold:cancel',
      ])

      expect(index).toBe(2)
      helper.dispose()
      expect(heard).toHaveBeenCalledTimes(4)
    })
})

test('media requests send discrete actions and resolve only their matching replies', async () => {
  const process = fake()
  const helper = createHelperProcess({ spawn: () => process.child })
  const pause = helper.media('pause')
  const play = helper.media('play')

  expect(sent(process)).toEqual([
    { id: 1, command: 'media', action: 'pause' },
    { id: 2, command: 'media', action: 'play' },
  ])

  process.child.stdout.write(JSON.stringify({ id: 2, ok: true }) + '\n')
  process.child.stdout.write(JSON.stringify({ id: 1, ok: true }) + '\n')
  await expect(pause).resolves.toBeUndefined()
  await expect(play).resolves.toBeUndefined()
  helper.dispose()
})

test.each(['media-unavailable', 'media-failed'])(
  'a %s reply rejects media without breaking paste',
  async (code) => {
    const process = fake()
    const helper = createHelperProcess({ spawn: () => process.child })
    const media = helper.media('pause')

    process.child.stdout.write(
      JSON.stringify({ id: 1, ok: false, error: { code, message: 'Unavailable' } }) + '\n',
    )

    await expect(media).rejects.toThrow(`${code}: Unavailable`)

    const paste = helper.paste('Still works')

    process.reply(2)
    await expect(paste).resolves.toEqual({ result: target, read: true })
    helper.dispose()
  },
)

test('a media request cannot accept a paste reply', async () => {
  const process = fake()
  const helper = createHelperProcess({ spawn: () => process.child })
  const media = helper.media('pause')

  process.reply(1)
  await expect(media).rejects.toThrow('does not match its media request')
  helper.dispose()
})

test('notches returns validated measurements without requiring accessibility', async () => {
  const process = fake()
  const helper = createHelperProcess({ spawn: () => process.child })
  const result = helper.notches()
  const notches = [{ displayId: 1, left: 610, width: 220, height: 38 }]

  expect(sent(process)).toEqual([{ id: 1, command: 'notches' }])
  process.child.stdout.write(JSON.stringify({ id: 1, ok: true, notches }) + '\n')
  await expect(result).resolves.toEqual(notches)
  helper.dispose()
})

test.each([
  { id: 1, ok: true, notches: [{ displayId: 1, left: 0, width: -1, height: 38 }] },
  { id: 1, ok: true },
  { id: 1, ok: false, error: { code: 'unknown-command', message: 'Unsupported' } },
])('unavailable or malformed notch measurements are unknown: %j', async (reply) => {
  const process = fake()
  const helper = createHelperProcess({ spawn: () => process.child })
  const result = helper.notches()

  process.child.stdout.write(JSON.stringify(reply) + '\n')
  await expect(result).resolves.toBeNull()
  helper.dispose()
})

test('a missing notch reply times out as unknown and a late reply leaves paste working', async () => {
  vi.useFakeTimers()

  const process = fake()
  const helper = createHelperProcess({ spawn: () => process.child })
  const result = helper.notches()

  await vi.advanceTimersByTimeAsync(1000)
  await expect(result).resolves.toBeNull()
  process.child.stdout.write(JSON.stringify({ id: 1, ok: true, notches: [] }) + '\n')

  const paste = helper.paste('Still works')

  process.reply(2)
  await expect(paste).resolves.toEqual({ result: target, read: true })
  helper.dispose()
  vi.useRealTimers()
})
