import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

const apps = [
  { name: 'Calculator', bundleId: 'com.apple.calculator' },
  { name: 'Dictionary', bundleId: 'com.apple.Dictionary' },
  { name: 'Calculator', bundleId: 'com.apple.calculator' },
]

const running = (name) => {
  try {
    execFileSync('pgrep', ['-x', name])

    return true
  } catch {
    return false
  }
}

const started = [...new Set(apps.map((app) => app.name))].filter((name) => !running(name))

const helper = spawn(process.argv[2] ?? 'native/macos-helper/.build/release/openyap-helper', [], {
  stdio: ['pipe', 'pipe', 'inherit'],
})

const savedText = execFileSync('pbpaste', { encoding: 'utf8' })
const lines = createInterface({ input: helper.stdout })[Symbol.asyncIterator]()

try {
  let id = 0

  for (const app of apps) {
    execFileSync('open', ['-a', app.name])
    await new Promise((resolve) => setTimeout(resolve, 1500))

    const front = execFileSync(
      'lsappinfo',
      [
        'info',
        '-only',
        'bundleid',
        execFileSync('lsappinfo', ['front'], { encoding: 'utf8' }).trim(),
      ],
      { encoding: 'utf8' },
    )

    assert.ok(
      front.includes(app.bundleId),
      `Another app took the focus before the paste: ${front.trim()}`,
    )

    helper.stdin.write(`${JSON.stringify({ id: ++id, command: 'paste', text: '1' })}\n`)

    const reply = JSON.parse((await lines.next()).value)

    console.log(`focused ${app.name}: ${JSON.stringify(reply)}`)
    assert.equal(reply.ok, true)
    assert.equal(reply.result.bundleId, app.bundleId)
  }

  console.log('PASS: one helper process reports the app that is focused at each paste')
} finally {
  helper.stdin.end()
  // The helper replaces the clipboard. Only its plain text is put back.
  execFileSync('pbcopy', { input: savedText })
  for (const name of started) execFileSync('pkill', ['-x', name])
}
