import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { harness, wait } from './paste-harness.mjs'

const music = (command) =>
  execFileSync('/usr/bin/osascript', ['-e', `tell application "Music" to ${command}`], {
    encoding: 'utf8',
  }).trim()

const original = {
  state: music('get player state as string'),
  position: Number(music('get player position')),
  track: null,
}

try {
  original.track = music('get persistent ID of current track')
} catch {
  console.log('Music has no current library track; preserving state and position only.')
}

const mode = process.argv[2] ?? 'EOF'

assert.ok(['EOF', 'SIGTERM'].includes(mode))

let h
let child

try {
  h = await harness('textedit', {}, { configure: false })
  execFileSync('/usr/bin/osascript', ['-e', 'tell application "Finder" to activate'])
  await wait(250)
  child = spawn(resolve('native/macos-helper/.build/release/openyap-helper'), [], { stdio: 'pipe' })
  child.stderr.pipe(process.stderr)

  const exited = once(child, 'exit')
  const pending = new Map()
  let buffer = ''
  let id = 0

  child.stdout.on('data', (data) => {
    buffer += data

    let newline

    while ((newline = buffer.indexOf('\n')) >= 0) {
      const reply = JSON.parse(buffer.slice(0, newline))

      buffer = buffer.slice(newline + 1)
      pending.get(reply.id)?.({ ...reply, at: performance.now() })
      pending.delete(reply.id)
    }
  })

  const request = (message) =>
    new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error(`Helper request timed out: ${JSON.stringify(message)}`)),
        8000,
      )

      timeout.unref()

      pending.set(++id, (reply) => {
        clearTimeout(timeout)
        resolve(reply)
      })

      child.stdin.write(JSON.stringify({ id, ...message }) + '\n')
    })

  const paste = request({ command: 'paste', text: 'OpenYap media queue reproduction' })

  await wait(100)

  const pauseAt = performance.now()
  const pause = request({ command: 'media', action: 'pause' })
  const [pasted, paused] = await Promise.all([paste, pause])

  console.log(
    `paste: ${JSON.stringify(pasted)}; pause: ${JSON.stringify(paused)}; pause latency ${(paused.at - pauseAt).toFixed(2)} ms`,
  )

  assert.equal(pasted.ok, true, `Paste blocked before reproduction: ${JSON.stringify(pasted)}`)
  assert.equal(pasted.read, false, 'Finder must leave the lazy paste unread')

  const settle = request({ command: 'settle' })

  if (mode === 'SIGTERM') void settle.catch(() => {})

  await wait(100)

  const playAt = performance.now()
  const play = request({ command: 'media', action: 'play' })
  let played

  if (mode === 'EOF') {
    child.stdin.end()

    const [settled, reply] = await Promise.all([settle, play])

    played = reply

    console.log(
      `settle: ${JSON.stringify(settled)}; play: ${JSON.stringify(played)}; play latency ${(played.at - playAt).toFixed(2)} ms`,
    )

    assert.ok(played.at < settled.at, 'Quit media play must reply before the pending settle')
  } else {
    played = await play

    const signalAt = performance.now()

    child.kill('SIGTERM')

    const [code] = await exited
    const exitMs = performance.now() - signalAt

    console.log(
      `play: ${JSON.stringify(played)}; play latency ${(played.at - playAt).toFixed(2)} ms; SIGTERM exit ${exitMs.toFixed(2)} ms during pending settle`,
    )

    assert.equal(code, 0)

    assert.ok(
      exitMs >= 120 && exitMs < 500,
      'SIGTERM must preserve the send window and bypass pending settle',
    )
  }
  if (mode === 'EOF') {
    const [code] = await exited

    assert.equal(code, 0)
  }

  assert.equal(paused.ok, true)
  assert.equal(played.ok, true)
  assert.ok(paused.at < pasted.at, 'Media pause must reply before the pending paste')
  assert.ok(played.at - playAt < 3000, 'Quit play must beat the application timeout')
  console.log(`PASS: media replies bypass pending paste and settle; ${mode} shutdown verified.`)
} finally {
  if (child && child.exitCode === null) child.kill('SIGTERM')
  if (h) await h.close()
  if (/^[A-F0-9]{16}$/.test(original.track) && original.state !== 'stopped') {
    music(
      `play (first track of library playlist 1 whose persistent ID is ${JSON.stringify(original.track)})`,
    )

    if (Number.isFinite(original.position)) music(`set player position to ${original.position}`)
  }
  if (original.state !== 'playing') music(original.state === 'paused' ? 'pause' : 'stop')

  console.log(`Restored Music ${original.state} at ${original.position}s.`)
}
