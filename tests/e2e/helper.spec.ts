import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { join } from 'node:path'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { promisify } from 'node:util'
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

test('the real helper answers hotkeys requests on their own queue and exits at EOF', async () => {
  const child = spawn(
    join(process.cwd(), 'native/macos-helper/.build/release/openyap-helper'),
    [],
    { stdio: 'pipe' },
  )

  let output = ''

  child.stdout.on('data', (data) => {
    output += String(data)
  })

  const exit = once(child, 'exit')

  child.stdin.end(
    [
      '{"id":1,"command":"hotkeys","hotkeys":{"toggle":null,"hold":null,"cancel":{"kind":"modifier","keyCode":61}}}',
      '{"id":2,"command":"hotkeys"}',
      '',
    ].join('\n'),
  )

  expect(await exit).toEqual([0, null])

  expect(
    output
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line)),
  ).toMatchObject([
    { id: 1, ok: false, error: { code: 'bad-request' } },
    { id: 2, ok: true },
  ])
})

test('the production Swift matcher preserves Hold and swallowing while Cancel is armed or disarmed', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-matcher-'))
  const run = promisify(execFile)
  const executable = join(directory, 'matcher-check')

  try {
    await run('swiftc', [
      'native/macos-helper/Sources/OpenYapHelper/Matcher.swift',
      'tests/e2e/fixtures/matcher/main.swift',
      '-o',
      executable,
    ])

    const result = await run(executable)

    expect(result.stdout.trim()).toBe('Matcher reconfiguration and Cancel checks passed')
    expect(result.stderr).toBe('')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
