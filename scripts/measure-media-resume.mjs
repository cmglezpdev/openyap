import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { expect } from '@playwright/test'
import { mediaPlaying } from '../src/main/platform/media-playing.ts'

const music = (command) =>
  execFileSync('/usr/bin/osascript', ['-e', `tell application "Music" to ${command}`], {
    encoding: 'utf8',
  }).trim()

const state = () => music('get player state as string')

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

const child = spawn(resolve('native/macos-helper/.build/release/openyap-helper'), [], {
  stdio: 'pipe',
})

const lines = createInterface({ input: child.stdout })
let id = 0

async function send(action) {
  const reply = once(lines, 'line')

  child.stdin.write(JSON.stringify({ id: ++id, command: 'media', action }) + '\n')
  assert.equal(JSON.parse((await reply)[0]).ok, true)
}

try {
  console.log(execFileSync('uptime', { encoding: 'utf8' }).trim())

  console.log(
    `Logical cores: ${execFileSync('sysctl', ['-n', 'hw.logicalcpu'], { encoding: 'utf8' }).trim()}`,
  )

  console.log(
    'Claim: the resume observation window covers the maximum of 12 release-helper play-reply to production osascript true-read completions, plus 100 ms margin. Includes detector process launch and read; excludes physical audio. Serial reads limit observation resolution. Independent Music state verifies real playback.',
  )

  music(
    `play track ${JSON.stringify(process.env.OPENYAP_MEDIA_TRACK ?? 'spike')} of library playlist 1`,
  )

  await expect.poll(state).toBe('playing')

  const runs = []

  for (let index = 0; index < 12; index++) {
    await send('pause')
    await expect.poll(state).toBe('paused')
    await expect.poll(mediaPlaying).toBe(false)
    await send('play')

    const start = performance.now()
    let reads = 0

    do {
      reads++
      assert.ok(performance.now() - start < 5000, 'MediaRemote never reported playing')
    } while (!(await mediaPlaying()))

    const elapsed = performance.now() - start

    runs.push(elapsed)
    await expect.poll(state).toBe('playing')

    console.log(
      `Run ${index + 1}: ${elapsed.toFixed(2)} ms, ${reads} detector reads; Music playing confirmed`,
    )
  }

  const sorted = [...runs].sort((a, b) => a - b)

  console.log(
    `12/12 successful resumes, 0 errors. Min ${sorted[0].toFixed(2)} ms, median ${((sorted[5] + sorted[6]) / 2).toFixed(2)} ms, max ${sorted.at(-1).toFixed(2)} ms. Window ${Math.ceil(sorted.at(-1)) + 100} ms = ceil(max) + 100 ms margin.`,
  )
} finally {
  child.stdin.end()
  await once(child, 'exit')

  if (/^[A-F0-9]{16}$/.test(original.track) && original.state !== 'stopped') {
    music(
      `play (first track of library playlist 1 whose persistent ID is ${JSON.stringify(original.track)})`,
    )

    if (Number.isFinite(original.position)) music(`set player position to ${original.position}`)
  }
  if (original.state !== 'playing') music(original.state === 'paused' ? 'pause' : 'stop')

  console.log(`Restored Music ${original.state} at ${original.position}s.`)
}
