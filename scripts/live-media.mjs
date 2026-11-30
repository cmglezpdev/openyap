import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { expect } from '@playwright/test'
import { harness, wait } from './paste-harness.mjs'

const music = (command) =>
  execFileSync('/usr/bin/osascript', ['-e', `tell application "Music" to ${command}`], {
    encoding: 'utf8',
  }).trim()

const play = () =>
  music(
    `play track ${JSON.stringify(process.env.OPENYAP_MEDIA_TRACK ?? 'spike')} of library playlist 1`,
  )

const state = () => music('get player state as string')

const original = {
  state: state(),
  position: Number(music('get player position')),
  track: state() === 'stopped' ? null : music('get persistent ID of current track'),
}

const optionD = ['d:58:o', 'w:20', 'd:2:o', 'w:40', 'u:2:o', 'w:20', 'u:58:-']
let h

const commands = () =>
  h.app.evaluate(() =>
    performance
      .getEntriesByType('mark')
      .filter((entry) => entry.name.startsWith('openyap:media-send:'))
      .map((entry) => entry.name.split(':').at(-1)),
  )

async function toggle(recording) {
  await h.focus()
  await h.ax('post', ...optionD)

  await expect
    .poll(() =>
      h.pill.evaluate(() => window.pasteSessions.some((session) => session.state === 'recording')),
    )
    .toBe(recording)

  if (!recording) await h.delivered(await h.pill.evaluate(() => window.pasteSessions.length))
}

try {
  h = await harness('textedit', { rawText: 'Media test.\n' })

  const page = h.app.windows().find((page) => page !== h.pill)

  await page.getByRole('combobox', { name: 'Recording sound' }).selectOption('off')
  await expect(page.getByRole('combobox', { name: 'Recording sound' })).toBeEnabled()

  console.log(
    'Real built Electron app, release Swift helper and hotkey tap, synthetic Option+D HID events, Music ground truth via independent AppleScript. Fake microphone and local transcription provider.',
  )

  play()
  await expect.poll(state).toBe('playing')
  await toggle(true)
  await expect.poll(state).toBe('paused')

  const atPause = Number(music('get player position'))

  await wait(250)
  assert.equal(Number(music('get player position')), atPause)

  console.log(
    `(1) Playing Music paused during recording at ${atPause}s and its position stayed fixed. Commands: ${JSON.stringify(await commands())}`,
  )

  await toggle(false)
  await expect.poll(state).toBe('playing')

  console.log(
    `(1) Music resumed when no session recorded. Commands: ${JSON.stringify(await commands())}`,
  )

  music('stop')
  await expect.poll(state).toBe('stopped')

  const beforeEmpty = await commands()

  await toggle(true)
  await wait(1200)
  assert.equal(state(), 'stopped')
  await toggle(false)
  await wait(1000)
  assert.equal(state(), 'stopped')
  assert.deepEqual(await commands(), beforeEmpty)

  console.log(
    '(2) Nothing playing: stopped before, during and after recording; no media request sent.',
  )

  play()
  await expect.poll(state).toBe('playing')
  music('pause')
  await expect.poll(state).toBe('paused')

  const beforeManual = await commands()
  const manualPosition = Number(music('get player position'))

  await toggle(true)
  await wait(1200)
  await toggle(false)
  await wait(1000)
  assert.equal(state(), 'paused')
  assert.equal(Number(music('get player position')), manualPosition)
  assert.deepEqual(await commands(), beforeManual)

  console.log(
    `(3) Music paused by the user before dictation remained paused at ${manualPosition}s; no media request sent.`,
  )

  play()
  await expect.poll(state).toBe('playing')
  await toggle(true)
  await expect.poll(state).toBe('paused')

  const beforeQuit = await commands()

  await h.close()
  h = null
  await expect.poll(state).toBe('playing')

  console.log(
    `(4) Quit during a held pause resumed Music before helper shutdown. Requests before quit: ${JSON.stringify(beforeQuit)}`,
  )

  for (const mode of ['EOF', 'SIGTERM']) {
    play()
    await expect.poll(state).toBe('playing')
    music('pause')
    await expect.poll(state).toBe('paused')

    const child = spawn(resolve('native/macos-helper/.build/release/openyap-helper'), [], {
      stdio: 'pipe',
    })

    const exited = once(child, 'exit')

    const reply = new Promise((resolve, reject) => {
      child.once('error', reject)

      child.stdout.once('data', (data) => {
        resolve(JSON.parse(String(data)))
      })
    })

    child.stdin.write(JSON.stringify({ id: 1, command: 'media', action: 'play' }) + '\n')
    assert.deepEqual(await reply, { id: 1, ok: true })

    const acknowledged = performance.now()

    if (mode === 'EOF') child.stdin.end()
    else child.kill('SIGTERM')

    const [code] = await exited
    const exitMs = performance.now() - acknowledged

    assert.equal(code, 0)

    assert.ok(
      exitMs >= 120,
      'Helper must keep the async media command alive for the remainder of 150 ms',
    )

    await expect.poll(state).toBe('playing')

    console.log(
      `(5) ${mode} immediately after media play reply: helper exited in ${exitMs.toFixed(2)} ms; Music playing confirmed.`,
    )
  }

  console.log('PASS: all three S3 scenarios and quit through the built app and real helper.')
} catch (error) {
  process.exitCode = 1
  console.error(error.stack ?? String(error))
} finally {
  try {
    if (h) await h.close()
  } finally {
    if (/^[A-F0-9]{16}$/.test(original.track) && original.state !== 'stopped') {
      music(
        `play (first track of library playlist 1 whose persistent ID is ${JSON.stringify(original.track)})`,
      )

      if (Number.isFinite(original.position))
        await expect
          .poll(() => {
            try {
              music(`set player position to ${original.position}`)

              return true
            } catch {
              return false
            }
          })
          .toBe(true)
    }
    if (original.state !== 'playing') music(original.state === 'paused' ? 'pause' : 'stop')
  }

  console.log(
    `Restored original Music state ${original.state} and position ${Number.isFinite(original.position) ? `${original.position}s` : 'unavailable, left alone'}.`,
  )
}
