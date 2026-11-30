import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const directory = await realpath(await mkdtemp('/tmp/openyap-p6-helper-'))
const driver = join(directory, 'accessibility')
const file = join(directory, 'p6-hotkeys.txt')

const ax = async (...args) => {
  const { stdout } = await exec(driver, args.map(String))

  return stdout.trim() ? JSON.parse(stdout) : null
}

const defaults = {
  toggle: { kind: 'chord', keyCode: 2, modifiers: ['option'] },
  hold: { kind: 'modifier', keyCode: 61 },
}

const bundleId = 'com.apple.TextEdit'
let target
let helper
const events = []
let nextId = 0
const acks = new Map()

function configure(hotkeys) {
  const id = ++nextId

  helper.stdin.write(JSON.stringify({ id, command: 'hotkeys', hotkeys }) + '\n')

  return new Promise((resolve) => acks.set(id, resolve))
}

const post = (...steps) => ax('post', ...steps)
const text = async () => (await ax('read', bundleId, target.pid)).text

async function eventually(expected, message) {
  const deadline = performance.now() + 3000
  let value = await text()

  while (value !== expected && performance.now() < deadline) {
    await wait(100)
    value = await text()
  }

  assert.equal(value, expected, message)
}

const phases = () => events.splice(0).map((event) => `${event.action}:${event.phase}`)
const d = (key, flags = '-') => `d:${key}:${flags}`
const u = (key, flags = '-') => `u:${key}:${flags}`
const r = (key, flags = '-') => `r:${key}:${flags}`

try {
  await exec('swiftc', [resolve('scripts/paste-accessibility.swift'), '-o', driver])
  console.log(`Native permissions: ${JSON.stringify(await ax('trust'))}`)
  await writeFile(file, '')
  await exec('open', ['-a', 'TextEdit', file])

  for (let attempt = 0; attempt < 60 && !target; attempt++) {
    target = (await ax('windows', bundleId)).find((item) => item.title.includes(basename(file)))
    if (!target) await wait(500)
  }

  assert.ok(target, 'TextEdit window not found')
  await ax('focus', bundleId, target.pid, target.title)

  helper = spawn(resolve('native/macos-helper/.build/release/openyap-helper'), [], {
    stdio: ['pipe', 'pipe', 'inherit'],
  })

  createInterface({ input: helper.stdout }).on('line', (line) => {
    const message = JSON.parse(line)

    if (message.event === 'hotkey') events.push(message)
    else acks.get(message.id)?.(message)
  })

  assert.deepEqual(await configure(defaults), { id: 1, ok: true })
  await wait(300)

  const presses = 5
  const toggleSteps = []

  for (let index = 0; index < presses; index++)
    toggleSteps.push(
      d(58, 'o'),
      'w:20',
      d(2, 'o'),
      'w:260',
      r(2, 'o'),
      'w:50',
      r(2, 'o'),
      'w:50',
      r(2, 'o'),
      u(2, 'o'),
      'w:20',
      u(58),
      'w:50',
    )
  await post(...toggleSteps)
  await wait(200)
  assert.deepEqual(phases(), Array(presses).fill(['toggle:down', 'toggle:up']).flat())
  assert.equal(await text(), '', 'Option+D with repeats left a character in TextEdit')

  console.log(
    `Option+D, ${presses} presses with repeats: toggle down and up ${presses} times, TextEdit text ""`,
  )

  await post(d(58, 'o'), 'w:20', d(2, 'o'), 'w:200', u(58), 'w:120', r(2), 'w:30', u(2))
  await wait(200)
  assert.deepEqual(phases(), ['toggle:down', 'toggle:up'])
  assert.equal(await text(), '', 'Releasing Option first left a character in TextEdit')
  console.log('Option released before D: one down, one up, TextEdit text ""')

  await post(d(61, 'o'), 'w:300', u(61))
  await wait(200)
  assert.deepEqual(phases(), ['hold:down', 'hold:up'])
  assert.equal(await text(), '')
  console.log('Right Option alone: hold down, hold up, TextEdit text ""')

  await post(d(61, 'o'), 'w:50', d(7, 'o'), 'w:30', u(7, 'o'), 'w:300', u(61))
  await wait(200)
  assert.deepEqual(phases(), ['hold:down', 'hold:cancel'])
  await eventually('≈', 'Right Option plus a letter must type normally')
  console.log('Right Option plus X: hold down, hold cancel, no hold up, TextEdit text "≈"')

  await post(d(61, 'o'), 'w:50', d(2, 'o'), 'w:100', u(2, 'o'), 'w:50', u(61))
  await wait(200)
  assert.deepEqual(phases(), ['hold:down', 'hold:cancel', 'toggle:down', 'toggle:up'])
  assert.equal(await text(), '≈', 'Option+D while Right Option is held must be swallowed')

  console.log(
    'Right Option, then Option+D: hold down, hold cancel, toggle down, toggle up, nothing typed',
  )

  await post(d(2), u(2), d(2, 'os'), 'w:50', u(2, 'os'))
  await wait(200)
  assert.deepEqual(phases(), [])

  const typed = await text()

  assert.ok(
    typed.startsWith('≈d') && typed.length > 2,
    `Plain D and Option+Shift+D must pass through, got ${JSON.stringify(typed)}`,
  )

  console.log(`Plain D and Option+Shift+D: no events, TextEdit text ${JSON.stringify(typed)}`)

  const clipboard = (await exec('pbpaste')).stdout

  await post(d(61, 'o'), 'w:100')

  const pasteId = ++nextId

  helper.stdin.write(JSON.stringify({ id: pasteId, command: 'paste', text: 'P' }) + '\n')
  assert.equal((await new Promise((resolve) => acks.set(pasteId, resolve))).ok, true)
  await wait(200)
  await post(u(61))
  await wait(200)

  await new Promise((resolve, reject) => {
    const copy = spawn('pbcopy')

    copy.once('exit', resolve).once('error', reject)
    copy.stdin.end(clipboard)
  })

  assert.deepEqual(
    phases(),
    ['hold:down', 'hold:up'],
    'The helper paste must not cancel a held Right Option',
  )

  await eventually(`${typed}P`, 'The paste during the hold must land in TextEdit')
  console.log('Paste while Right Option is held: hold down, hold up, no cancel, the paste lands')

  assert.equal(
    (await configure({ toggle: { kind: 'modifier', keyCode: 55 }, hold: null })).ok,
    true,
  )

  await post(d(55, 'm'), 'w:50', d(8, 'm'), 'w:30', u(8, 'm'), u(55))
  await wait(200)
  assert.deepEqual(phases(), ['toggle:cancel'], 'Command+C must not toggle a Left Command binding')
  await post(d(55, 'm'), 'w:50', u(55))
  await wait(200)

  assert.deepEqual(
    phases(),
    ['toggle:down', 'toggle:up'],
    'A clean Left Command tap must toggle on release',
  )

  console.log(
    'Toggle on Left Command alone: Command+C gives only a cancel, a clean tap gives toggle down and up on release',
  )

  const beforeRepeat = await text()

  assert.equal(
    (
      await configure({
        hold: { kind: 'chord', keyCode: 2, modifiers: ['option'] },
        toggle: { kind: 'chord', keyCode: 2, modifiers: ['option', 'shift'] },
      })
    ).ok,
    true,
  )

  await post(d(2, 'o'), 'w:50', r(2, 'os'), 'w:30', r(2, 'os'), u(2, 'os'))
  await wait(200)

  assert.deepEqual(
    phases(),
    ['hold:down', 'hold:up'],
    'A repeat of a held key must not start the other binding',
  )

  assert.equal(await text(), beforeRepeat)

  console.log(
    'Hold on Option+D, toggle on Option+Shift+D, Shift added mid-hold: repeats stay with the hold, nothing typed',
  )

  assert.deepEqual(await configure(null), { id: nextId, ok: true })
  await post(d(58, 'o'), d(2, 'o'), 'w:50', u(2, 'o'), u(58), d(61, 'o'), 'w:50', u(61))
  await wait(200)
  assert.deepEqual(phases(), [])
  assert.ok((await text()).includes('∂'), 'With the config off, Option+D must reach the app')
  console.log('Config null: no events and Option+D reaches TextEdit as ∂')

  assert.deepEqual(
    await configure({ ...defaults, toggle: { kind: 'chord', keyCode: 2, modifiers: [] } }),
    { id: nextId, ok: false, error: { code: 'bad-request', message: 'Invalid hotkeys' } },
  )

  console.log('An invalid config is refused with bad-request')

  const before = (await text()).split('∂').length - 1

  const parent = spawn(
    process.execPath,
    [
      '-e',
      `
    const helper = require('node:child_process').spawn(process.argv[1], [], { stdio: ['pipe', 'pipe', 'inherit'] })
    helper.stdin.write(JSON.stringify({ id: 1, command: 'hotkeys', hotkeys: ${JSON.stringify(defaults)} }) + '\\n')
    helper.stdout.once('data', () => { console.log(helper.pid) })
    setInterval(() => {}, 1000)
  `,
      resolve('native/macos-helper/.build/release/openyap-helper'),
    ],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  )

  const orphanPid = Number(
    await new Promise((resolve) =>
      parent.stdout.once('data', (data) => {
        resolve(String(data).trim())
      }),
    ),
  )

  await wait(300)
  await post(d(58, 'o'), d(2, 'o'), 'w:50', u(2, 'o'), u(58))

  assert.equal(
    (await text()).split('∂').length - 1,
    before,
    'The helper should swallow Option+D while its parent lives',
  )

  parent.kill('SIGKILL')

  const killedAt = performance.now()

  while (performance.now() - killedAt < 3000) {
    try {
      process.kill(orphanPid, 0)
    } catch {
      break
    }

    await wait(10)
  }

  assert.throws(() => process.kill(orphanPid, 0), 'The helper outlived its parent')

  const exitMs = performance.now() - killedAt

  await post(d(58, 'o'), d(2, 'o'), 'w:50', u(2, 'o'), u(58))

  assert.equal(
    (await text()).split('∂').length - 1,
    before + 1,
    'Option+D must reach TextEdit once the helper is gone',
  )

  console.log(
    `Parent killed with SIGKILL: the helper exited after ${exitMs.toFixed(0)} ms and Option+D types ∂ again`,
  )

  const terminated = spawn(resolve('native/macos-helper/.build/release/openyap-helper'), [], {
    stdio: ['pipe', 'pipe', 'inherit'],
  })

  terminated.stdin.write(JSON.stringify({ id: 1, command: 'hotkeys', hotkeys: defaults }) + '\n')
  await wait(300)

  const exited = new Promise((resolve) =>
    terminated.once('exit', (code, signal) => {
      resolve({ code, signal })
    }),
  )

  terminated.kill('SIGTERM')

  assert.deepEqual(await Promise.race([exited, wait(2000).then(() => 'timeout')]), {
    code: 0,
    signal: null,
  })

  console.log('SIGTERM: the helper exits with code 0')
  console.log('PASS: real helper, synthetic HID events, real TextEdit')
} catch (error) {
  process.exitCode = 1
  console.error(error.stack ?? String(error))
} finally {
  helper?.stdin.end()

  if (target) {
    await ax('focus', bundleId, target.pid, target.title).catch(() => {})
    await ax('key', 1).catch(() => {})
    await ax('key', 13).catch(() => {})
  }

  await rm(directory, { recursive: true, force: true })
}
