// Drives packaged updater IPC with a temporary wrapper in generated output only.
// Usage: node scripts/verify-updater.mjs <scratch folder> prepare|accept|reject
// scratch/install/OpenYap.app is the installed version; scratch/feed holds the newer zip and manifest,
// with the changelog line that scripts/release-notes.mjs writes from scratch/CHANGELOG.md.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { appendFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { _electron, expect } from '@playwright/test'

const [scratchArg, mode] = process.argv.slice(2)

assert(
  scratchArg && ['prepare', 'accept', 'reject'].includes(mode),
  'Usage: node scripts/verify-updater.mjs <scratch folder> prepare|accept|reject',
)

const scratch = resolve(scratchArg)
// Squirrel relaunches through LaunchServices without the original environment or args.
// Wrap only the generated build before signing so the relaunched proof stays isolated.
const runtimeLog = join(scratch, 'runtime.jsonl')
const relaunchedUserData = join(scratch, 'userdata-relaunch')

if (mode === 'prepare') {
  await mkdir(relaunchedUserData, { recursive: true })

  const mainPath = resolve('out/main/index.js')
  const original = await readFile(mainPath, 'utf8')

  assert(
    !original.includes('const updaterProofApp'),
    'Build is already wrapped; run pnpm build first',
  )

  await writeFile(join(scratch, 'main-unwrapped.js'), original)

  const prefix = `
process.env.OPENYAP_BACKGROUND = '1';
process.env.OPENYAP_PLATFORM = 'clipboard-only';
process.env.OPENYAP_ACCESSIBILITY = 'granted';
process.env.OPENYAP_UPDATE_FEED = require('node:fs').readFileSync(${JSON.stringify(join(scratch, 'feed-url'))}, 'utf8');
const updaterProofApp = require('electron').app;
updaterProofApp.commandLine.appendSwitch('mute-audio');
if (!process.argv.some(arg => arg.startsWith('--user-data-dir='))) updaterProofApp.setPath('userData', ${JSON.stringify(relaunchedUserData)});
const updaterProofLog = data => require('node:fs').appendFileSync(${JSON.stringify(runtimeLog)}, JSON.stringify({ ...data, version: updaterProofApp.getVersion(), userData: updaterProofApp.getPath('userData') }) + ${JSON.stringify('\n')});
updaterProofApp.whenReady().then(() => updaterProofLog({ type: 'ready' }));
updaterProofApp.on('browser-window-created', (_event, window) => window.once('ready-to-show', () => setImmediate(() => updaterProofLog({ type: 'window', title: window.getTitle(), opacity: window.getOpacity(), focused: window.isFocused() }))));
updaterProofApp.on('will-quit', () => updaterProofLog({ type: 'will-quit' }));
`

  await writeFile(mainPath, prefix + original)

  console.log(
    'Wrapped generated main build for hidden, muted, isolated relaunch; src is unchanged.',
  )

  process.exit(0)
}

const bundle = join(scratch, 'install/OpenYap.app')
const executable = join(bundle, 'Contents/MacOS/OpenYap')
const userData = join(scratch, `userdata-${mode}`)
const artifacts = join(scratch, mode)

await rm(artifacts, { recursive: true, force: true })
await rm(runtimeLog, { force: true })
await mkdir(artifacts, { recursive: true })
await mkdir(userData, { recursive: true })

const version = () =>
  execFileSync(
    '/usr/libexec/PlistBuddy',
    ['-c', 'Print :CFBundleShortVersionString', join(bundle, 'Contents/Info.plist')],
    { encoding: 'utf8' },
  ).trim()

const initialVersion = version()
const expectedVersion = mode === 'accept' ? '0.0.2' : initialVersion
const states = []
const requests = []

const processes = () =>
  execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8' })
    .split('\n')
    .filter((line) => line.replace(/^\s*\d+ /, '').startsWith(executable))

assert.equal(processes().length, 0, 'A scratch instance is already running')

for (const name of ['io.github.cmglezpdev.openyap.ShipIt', 'openyap-updater'])
  await rm(join(homedir(), 'Library/Caches', name), { recursive: true, force: true })

const server = createServer(async (request, response) => {
  const file = basename(new URL(request.url, 'http://127.0.0.1').pathname)

  requests.push(file)

  try {
    const path = join(scratch, 'feed', file)
    const info = await stat(path)

    response.writeHead(200, { 'Content-Length': info.size })
    createReadStream(path).pipe(response)
  } catch {
    response.writeHead(404).end()
  }
})

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))

const address = server.address()

assert(address && typeof address !== 'string')
await writeFile(join(scratch, 'feed-url'), `http://127.0.0.1:${address.port}`)

const env = {
  ...process.env,
  OPENYAP_BACKGROUND: '1',
  OPENYAP_PLATFORM: 'clipboard-only',
  OPENYAP_ACCESSIBILITY: 'granted',
  OPENYAP_UPDATE_FEED: `http://127.0.0.1:${address.port}`,
}

delete env.ELECTRON_RUN_AS_NODE
delete env.ELECTRON_RENDERER_URL
delete env.OPENYAP_PERF
delete env.OPENYAP_E2E_VISIBLE

let app
let launchedProcess
let result

try {
  app = await _electron.launch({
    executablePath: executable,
    args: [
      `--user-data-dir=${userData}`,
      '--mute-audio',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
    env,
  })

  launchedProcess = app.process()
  launchedProcess.stdout?.on('data', (data) => void appendFile(join(artifacts, 'app.log'), data))
  launchedProcess.stderr?.on('data', (data) => void appendFile(join(artifacts, 'app.log'), data))
  assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), userData)
  assert.equal(await app.evaluate(({ app }) => app.getVersion()), initialVersion)

  await expect
    .poll(async () => Promise.all(app.windows().map((page) => page.title())))
    .toContain('OpenYap')

  const main = (
    await Promise.all(app.windows().map(async (page) => ({ page, title: await page.title() })))
  ).find(({ title }) => title === 'OpenYap').page

  await main.waitForLoadState('domcontentloaded')

  await main.exposeFunction('recordUpdate', async (state) => {
    states.push(state)

    await appendFile(
      join(artifacts, 'states.jsonl'),
      JSON.stringify({ at: new Date().toISOString(), ...state }) + '\n',
    )
  })

  const first = await main.evaluate(async () => {
    window.openyapApp.onUpdate((state) => window.recordUpdate(state))

    const reply = await window.openyapApp.getUpdate()

    if (reply.ok) await window.recordUpdate(reply.value.state)

    return reply
  })

  assert(first.ok)

  await expect
    .poll(async () => (await main.evaluate(() => window.openyapApp.getUpdate())).value.state.kind)
    .toBe('available')

  // Exercise the manual intent after the dashboard's automatic check.
  assert((await main.evaluate(() => window.openyapApp.checkForUpdate())).ok)

  await expect
    .poll(async () => (await main.evaluate(() => window.openyapApp.getUpdate())).value.state.kind)
    .toBe('available')

  const available = await main.evaluate(() => window.openyapApp.getUpdate())

  // The 0.0.3 feed has no changelog line, so reject also proves that an update without one is still offered.
  assert.deepEqual(
    available.value.state.release.changelog,
    mode === 'accept'
      ? [
          {
            version: '0.0.2',
            date: '2026-12-17',
            sections: [
              { title: 'Features', items: ['Install updates from the dashboard.'] },
              { title: 'Fixes', items: ['Flush history before restarting.'] },
            ],
          },
        ]
      : [],
  )

  const windows = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().map((window) => ({
      title: window.getTitle(),
      opacity: window.getOpacity(),
      focused: window.isFocused(),
    })),
  )

  assert(windows.every((window) => window.opacity === 0 && !window.focused))
  await main.evaluate(() => window.openyapApp.installUpdate())

  if (mode === 'accept') {
    await expect.poll(() => states.at(-1)?.kind, { timeout: 90000 }).toBe('installing')
    await expect.poll(version, { timeout: 90000 }).toBe(expectedVersion)
    await expect.poll(() => processes().length, { timeout: 30000 }).toBe(1)

    const runtime = async () =>
      (await readFile(runtimeLog, 'utf8'))
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))

    await expect
      .poll(
        async () =>
          (await runtime()).filter(
            (entry) => entry.version === expectedVersion && entry.type === 'window',
          ).length,
        { timeout: 30000 },
      )
      .toBe(2)

    const relaunchedRuntime = (await runtime()).filter((entry) => entry.version === expectedVersion)

    assert(relaunchedRuntime.every((entry) => entry.userData === relaunchedUserData))

    assert(
      relaunchedRuntime
        .filter((entry) => entry.type === 'window')
        .every((entry) => entry.opacity === 0 && !entry.focused),
    )

    result = {
      mode,
      initialVersion,
      bundleVersion: version(),
      relaunched: processes(),
      relaunchedRuntime,
      states,
      requests,
      windows,
    }

    assert(states.some((state) => state.kind === 'downloading' && state.received > 0))
  } else {
    await expect.poll(() => states.at(-1)?.kind, { timeout: 90000 }).toBe('error')

    const error = states.at(-1)

    assert.equal(error.retry, 'download')
    assert.match(error.message, /signature|code requirement/i)
    assert.equal(version(), expectedVersion)
    assert.equal(await app.evaluate(({ app }) => app.getVersion()), expectedVersion)
    assert(!states.some((state) => state.kind === 'installing'))

    result = {
      mode,
      initialVersion,
      bundleVersion: version(),
      runningVersion: await app.evaluate(({ app }) => app.getVersion()),
      error,
      states,
      requests,
      windows,
    }
  }

  await writeFile(join(artifacts, 'result.json'), JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(result, null, 2))
} finally {
  if (app && launchedProcess?.exitCode === null && !launchedProcess.signalCode)
    await app.close().catch(() => {})

  // Squirrel's relaunched instance is a different process, still uniquely identified by our scratch path.
  for (const line of processes()) {
    const pid = Number(line.trim().split(/\s+/)[0])

    process.kill(pid, 'SIGKILL')
  }

  await expect.poll(() => processes().length).toBe(0)
  await new Promise((resolve) => server.close(resolve))
  await writeFile(join(artifacts, 'requests.json'), JSON.stringify(requests, null, 2) + '\n')
  await rm(userData, { recursive: true, force: true })
}
