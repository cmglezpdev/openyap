import { spawn } from 'node:child_process'
import { access, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import electron from 'electron'

const count = Number(process.argv[2] ?? 10)

if (!Number.isSafeInteger(count) || count < 1 || process.argv.length > 3) {
  console.error('Usage: pnpm perf:cold-start [positive run count]')
  process.exit(1)
}

const root = fileURLToPath(new URL('..', import.meta.url))
// OPENYAP_BINARY measures a packaged app, for example dist/mac-arm64/OpenYap.app/Contents/MacOS/OpenYap.
// The app starts in the repository root, so a relative path is resolved here, against the caller's folder.
const binary = process.env.OPENYAP_BINARY ? resolve(process.env.OPENYAP_BINARY) : undefined

try {
  if (binary) {
    await access(binary)
  } else {
    await access(join(root, 'out/main/index.js'))
    await access(join(root, 'out/renderer/app/index.html'))
  }
} catch {
  console.error(
    binary
      ? `${binary} not found. Run pnpm dist first.`
      : 'Built app not found. Run pnpm build first.',
  )

  process.exit(1)
}

const timeoutMs = 10_000
const limitMs = 1500
const marker = 'OPENYAP_READY_TO_SHOW '
const env = { ...process.env, OPENYAP_PERF: '1', OPENYAP_BACKGROUND: '1' }

delete env.ELECTRON_RUN_AS_NODE
delete env.ELECTRON_RENDERER_URL

async function measure() {
  const userData = await mkdtemp(join(tmpdir(), 'openyap-cold-start-'))

  const result = await new Promise((resolve) => {
    let readyAt
    let invalidMarker = false
    let timedOut = false
    let spawnError
    let stderr = ''
    const startedAt = Date.now()

    const userDataFlag = `--user-data-dir=${userData}`

    const child = spawn(binary ?? electron, binary ? [userDataFlag] : ['.', userDataFlag], {
      cwd: root,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
    }, timeoutMs)

    const lines = createInterface({ input: child.stdout })

    lines.on('line', (line) => {
      if (!line.startsWith(marker)) return

      const timestamp = Number(line.slice(marker.length))

      if (readyAt !== undefined || !Number.isSafeInteger(timestamp) || timestamp < startedAt) {
        invalidMarker = true
      } else {
        readyAt = timestamp
      }
    })

    child.stderr.on('data', (chunk) => {
      stderr = (stderr + chunk).slice(-2000)
    })

    child.on('error', (error) => {
      spawnError = error.message
    })

    child.on('close', (code, signal) => {
      clearTimeout(timer)
      lines.close()

      const reason = timedOut
        ? `timeout after ${timeoutMs} ms`
        : spawnError
          ? spawnError
          : code !== 0
            ? `exit ${code}, signal ${signal}`
            : invalidMarker
              ? 'invalid or duplicate ready-to-show marker'
              : readyAt === undefined
                ? 'no ready-to-show marker'
                : readyAt - startedAt > timeoutMs
                  ? 'ready-to-show timestamp outside timeout'
                  : undefined

      if (reason) resolve({ ok: false, reason, stderr: stderr.trim() })
      else resolve({ ok: true, elapsedMs: readyAt - startedAt })
    })
  })

  await rm(userData, { recursive: true, force: true })

  return result
}

console.log(
  `Process spawn to dashboard ready-to-show, ${binary ?? 'built app'}, ${count} runs, limit ${limitMs} ms`,
)

const times = []
let failures = 0

for (let run = 1; run <= count; run++) {
  const result = await measure()

  if (result.ok) {
    times.push(result.elapsedMs)
    console.log(`Run ${run}/${count}: ${result.elapsedMs} ms`)
  } else {
    failures++
    console.error(`Run ${run}/${count}: FAILED (${result.reason})`)
    if (result.stderr) console.error(result.stderr)
  }
}

times.sort((a, b) => a - b)

const middle = Math.floor(times.length / 2)

const median =
  times.length === 0
    ? undefined
    : times.length % 2 === 0
      ? (times[middle - 1] + times[middle]) / 2
      : times[middle]

console.log(`Median: ${median ?? 'n/a'} ms`)
console.log(`Min: ${times[0] ?? 'n/a'} ms`)
console.log(`Max: ${times.at(-1) ?? 'n/a'} ms`)
console.log(`Failed runs: ${failures}/${count}`)
if (failures > 0 || median === undefined || median > limitMs) process.exitCode = 1
