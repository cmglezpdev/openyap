import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { _electron } from '@playwright/test'
import { createDeliverer, clipboardRestoreDelayMs } from '../src/main/platform/deliverer.ts'
import { rawHelper, restoreClipboard, wait } from './paste-harness.mjs'

// A Chromium target whose renderer main thread is busy when Command+V arrives, as Slack, VS Code, Cursor and browsers are under load.
const busyMs = [0, 150, 300, 600]
const chainedBusyMs = 1500
const rounds = Number(process.env.OPENYAP_BUSY_ROUNDS ?? 5)
const exec = promisify(execFile)
const directory = await realpath(await mkdtemp('/tmp/openyap-busy-'))
const driver = join(directory, 'accessibility')
const title = `OpenYap busy target ${basename(directory)}`
let app
let helper
let saved
let failures = 0

const results = new Map(
  busyMs.map((ms) => [ms, { dictation: 0, oldClipboard: 0, other: 0, clipboardRestored: 0 }]),
)

async function ax(...args) {
  const { stdout } = await exec(driver, args.map(String))

  return stdout.trim() ? JSON.parse(stdout) : null
}

const serialize = () =>
  app.evaluate(async ({ clipboard }) =>
    Promise.all(
      (await clipboard.read()).map((item) =>
        Promise.all(
          item.types.map(async (type) => {
            const value = await item.getType(type)

            return value instanceof Blob
              ? {
                  type,
                  kind: 'blob',
                  data: Buffer.from(await value.arrayBuffer()).toString('base64'),
                }
              : { type, kind: 'bookmark', data: value }
          }),
        ),
      ),
    ),
  )

try {
  await exec('swiftc', [resolve('scripts/paste-accessibility.swift'), '-o', driver])
  console.log(`Native permissions: ${JSON.stringify(await ax('trust'))}`)

  const main = join(directory, 'target.cjs')

  await writeFile(
    main,
    `const { app, BrowserWindow } = require('electron')
app.whenReady().then(() => {
  const window = new BrowserWindow({ width: 640, height: 320, title: process.env.BUSY_TITLE })
  window.loadURL('data:text/html,' + encodeURIComponent('<title>' + process.env.BUSY_TITLE + '</title><textarea id="t" style="width:95%;height:90%"></textarea><script>window.pastes=[];document.getElementById("t").addEventListener("paste",e=>pastes.push({at:performance.timeOrigin+performance.now(),text:e.clipboardData.getData("text/plain")}))</script>'))
})
`,
  )

  const env = { ...process.env, BUSY_TITLE: title }

  for (const name of Object.keys(env))
    if (name.startsWith('VSCODE_') || name.startsWith('CURSOR_') || name === 'ELECTRON_RUN_AS_NODE')
      delete env[name]
  app = await _electron.launch({ args: [main], env })
  saved = await serialize()

  const page = await app.firstWindow()

  await page.waitForSelector('#t')

  const pid = app.process().pid
  const bundleId = 'com.github.Electron'
  const windows = await ax('windows', bundleId)

  assert.ok(
    windows.some((item) => item.pid === pid && item.title === title),
    `Busy target window missing: ${JSON.stringify(windows)}`,
  )

  helper = rawHelper()

  const clipboard = {
    read: serialize,
    write: (items) => restoreClipboard(app, items),
    writeText: (text) =>
      app.evaluate(({ clipboard }, value) => {
        clipboard.writeText(value)
      }, text),
    readText: () => app.evaluate(({ clipboard }) => clipboard.readText()),
    has: (type) => app.evaluate(({ clipboard }, value) => clipboard.has(value), type),
    clear: () =>
      app.evaluate(({ clipboard }) => {
        clipboard.clear()
      }),
  }

  let reply

  const deliver = createDeliverer({
    clipboard,
    platform: {
      settle: async () => {
        await helper.settle()
      },
      async paste(text) {
        reply = await helper.paste(text)
        assert.equal(reply.result.bundleId, bundleId, 'Paste reached a different app')
        assert.equal(reply.result.windowTitle, title, 'Paste reached a different window')

        return {
          read: reply.read,
          target: {
            bundleId: reply.result.bundleId,
            appName: reply.result.appName,
            windowTitle: reply.result.windowTitle,
            project: null,
          },
        }
      },
    },
  })

  console.log(`Isolated target: ${JSON.stringify({ bundleId, pid, title })}`)

  console.log(
    `Real helper Command+V and the real createDeliverer from src/main/platform/deliverer.ts (restore delay ${clipboardRestoreDelayMs} ms). Electron clipboard in the target's main process. The renderer blocks its main thread for busyMs, starting just before each paste.`,
  )

  for (let round = 1; round <= rounds; round++)
    for (const [busy, result] of results) {
      const marker = `Old clipboard ${round}-${busy}`
      const token = `Dictation ${round}-${busy}`
      const focus = await ax('focus', bundleId, pid, title)

      assert.equal(focus.focused, pid, 'Busy target is not frontmost')
      await page.focus('#t')

      await page.evaluate(() => {
        document.getElementById('t').value = ''
        window.pastes = []
      })

      const focused = await page.evaluate(
        () => document.hasFocus() && document.activeElement?.id === 't',
      )

      if (!focused)
        throw new Error('Busy target textarea lost focus; aborting before any keystroke')

      await clipboard.writeText(marker)
      if (busy)
        await page.evaluate((ms) => {
          window.busy = {}

          setTimeout(() => {
            const start = performance.now()

            window.busy.start = performance.timeOrigin + start

            while (performance.now() - start < ms) {
              /* block the renderer main thread */
            }

            window.busy.end = performance.timeOrigin + performance.now()
          }, 0)
        }, busy)

      const started = Date.now()

      await deliver({ sessionId: 'busy', finalText: token })

      const restored = Date.now()

      await wait(busy + 400)

      const observed = await page.evaluate(() => ({
        text: document.getElementById('t').value,
        pastes: window.pastes,
        busy: window.busy,
      }))

      const clipboardRestored = (await clipboard.readText()) === marker

      if (clipboardRestored) result.clipboardRestored++

      const outcome =
        observed.text === token ? 'dictation' : observed.text === marker ? 'oldClipboard' : 'other'

      result[outcome]++

      console.log(
        `busy=${busy} ms round=${round}: ${outcome === 'dictation' ? 'PASS dictation' : outcome === 'oldClipboard' ? 'FAIL old clipboard' : 'FAIL other'}; textarea=${JSON.stringify(observed.text)}; helperRead=${reply.read ?? 'n/a'}; deliverMs=${restored - started}; pasteEventAfterDeliverStartMs=${observed.pastes[0] ? Math.round(observed.pastes[0].at - started) : 'none'}; oldClipboardRestoredAfter=${clipboardRestored}`,
      )
    }

  for (const [busy, result] of results) console.log(JSON.stringify({ busyMs: busy, ...result }))
  const lost = [...results.values()].reduce(
    (sum, result) => sum + result.oldClipboard + result.other,
    0,
  )

  console.log(
    lost
      ? `REPRODUCED: ${lost} of ${rounds * busyMs.length} pastes did not deliver the dictation`
      : `ALL DELIVERED: all ${rounds * busyMs.length} pastes delivered the dictation`,
  )

  if (lost) process.exitCode = 1

  // Two dictations ready together while the target stays busy past the helper's read cap. The second must not replace the first on the clipboard before the target reads it.
  let chainedLost = 0

  for (let round = 1; round <= rounds; round++) {
    const tokens = [`First ${round}. `, `Second ${round}.`]
    const focus = await ax('focus', bundleId, pid, title)

    assert.equal(focus.focused, pid, 'Busy target is not frontmost')
    await page.focus('#t')

    await page.evaluate(() => {
      document.getElementById('t').value = ''
      window.pastes = []
    })

    await clipboard.writeText(`Old clipboard chained ${round}`)

    await page.evaluate((ms) => {
      setTimeout(() => {
        const start = performance.now()

        while (performance.now() - start < ms) {
          /* block the renderer main thread */
        }
      }, 0)
    }, chainedBusyMs)

    const reads = []

    for (const token of tokens) {
      await deliver({ sessionId: 'busy', finalText: token })
      reads.push(reply.read)
    }

    await wait(chainedBusyMs + 400)

    const text = await page.evaluate(() => document.getElementById('t').value)
    const passed = text === tokens.join('')

    if (!passed) chainedLost++

    console.log(
      `chained busy=${chainedBusyMs} ms round=${round}: ${passed ? 'PASS both in order' : 'FAIL'}; textarea=${JSON.stringify(text)}; helperRead=${JSON.stringify(reads)}`,
    )
  }

  console.log(
    chainedLost
      ? `REPRODUCED: ${chainedLost} of ${rounds} chained rounds lost or repeated a dictation`
      : `ALL DELIVERED: all ${rounds} chained rounds hold both dictations in order`,
  )

  if (chainedLost) process.exitCode = 1
} catch (error) {
  failures++
  process.exitCode = 1
  console.error(error.stack ?? String(error))
} finally {
  console.log(`Setup/run errors: ${failures}`)
  helper?.close()

  try {
    if (app && saved) await restoreClipboard(app, saved)
  } finally {
    if (app) await app.close()

    await rm(directory, { recursive: true, force: true })
  }

  if (saved) console.log('Original clipboard restored; busy target closed.')
}
