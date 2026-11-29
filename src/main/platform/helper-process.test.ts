import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { expect, test, vi } from 'vitest'
import { createHelperProcess } from './helper-process'

const target = { bundleId: 'com.apple.TextEdit', appName: 'TextEdit', windowTitle: 'Untitled', documentUrl: null }
function fake() {
  const events = new EventEmitter()
  const child = Object.assign(events, { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill: vi.fn(() => true) })
  const writes: string[] = []
  child.stdin.on('data', chunk => { writes.push(String(chunk)) })
  return {
    child, writes,
    reply(id: number, result = target, read = true) { child.stdout.write(JSON.stringify({ id, ok: true, read, result }) + '\n') },
    exit(code: number) { events.emit('exit', code, null) },
  }
}
test('a warm helper pastes the text and matches replies by id in either order', async () => {
  const process = fake()
  const spawn = vi.fn(() => process.child)
  const helper = createHelperProcess({ spawn })
  expect(spawn).toHaveBeenCalledTimes(1)
  const first = helper.paste('One')
  const second = helper.paste('Two')
  expect(process.writes.map(line => JSON.parse(line))).toEqual([{ id: 1, command: 'paste', text: 'One' }, { id: 2, command: 'paste', text: 'Two' }])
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
  expect(process.writes.map(line => JSON.parse(line))).toEqual([{ id: 1, command: 'settle' }])
  process.child.stdout.write(JSON.stringify({ id: 1, ok: true }) + '\n')
  await expect(settled).resolves.toBeUndefined()
  const pasted = helper.paste('One')
  process.child.stdout.write(JSON.stringify({ id: 2, ok: true }) + '\n')
  await expect(pasted).rejects.toThrow('Malformed helper reply: Reply 2 does not match its paste request')
  helper.dispose()
})
test('one crash restarts and resends the request and a successful reply resets the budget', async () => {
  const children = [fake(), fake(), fake()]
  const spawn = vi.fn(() => {
    const child = children[spawn.mock.calls.length - 1]
    if (!child) throw new Error('Too many spawns')
    return child.child
  })
  const helper = createHelperProcess({ spawn })
  const first = helper.paste('Dictation')
  children[0]?.child.stdin.emit('error', new Error('write EPIPE'))
  children[0]?.exit(1)
  expect(children[1]?.writes.map(line => JSON.parse(line))).toEqual([{ id: 1, command: 'paste', text: 'Dictation' }])
  children[1]?.reply(1)
  expect((await first).result).toEqual(target)
  const second = helper.paste('Dictation')
  children[1]?.exit(2)
  children[2]?.reply(2)
  expect((await second).result).toEqual(target)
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
  const result = helper.paste('Dictation')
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
test.each(['not-json', '{"id":1,"ok":true,"read":true,"result":{}}', `{"id":1,"ok":true,"result":${JSON.stringify(target)}}`])('a malformed reply rejects pending requests: %s', async line => {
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
  process.child.stdout.emit('data', Buffer.from(JSON.stringify({ id: 1, ok: false, error: { code: 'accessibility-denied', message: 'Denied' } }) + '\n'))
  await expect(result).rejects.toThrow('accessibility-denied: Denied')
  expect(spawn).toHaveBeenCalledTimes(1)
  helper.dispose()
})
