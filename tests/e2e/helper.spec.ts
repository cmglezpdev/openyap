import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'

test('the real helper rejects malformed input, dispatches unknown commands and exits at EOF', async () => {
  const child = spawn(
    join(process.cwd(), 'native/macos-helper/.build/release/openyap-helper'),
    [],
    { stdio: 'pipe' },
  )

  let output = ''
  let errors = ''

  child.stdout.on('data', (data) => {
    output += String(data)
  })

  child.stderr.on('data', (data) => {
    errors += String(data)
  })

  const exit = once(child, 'exit')

  child.stdin.end(
    'not json\n{"id":1,"command":"not-a-command"}\n{"id":"wrong","command":"paste"}\n',
  )

  expect(await exit).toEqual([0, null])

  const lines = output
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))

  expect(lines).toMatchObject([
    { id: null, ok: false, error: { code: 'bad-request' } },
    { id: 1, ok: false, error: { code: 'unknown-command' } },
    { id: null, ok: false, error: { code: 'bad-request' } },
  ])

  expect(errors).toBe('')
})
