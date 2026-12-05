import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect } from '@playwright/test'
import { launch, windowByTitle } from '../tests/e2e/helpers.ts'
import { providerServer } from '../src/main/providers/test-server.ts'
import { configureCompatible } from '../tests/e2e/provider-helpers.ts'

// The comparison mode destroys the window between opens; the shipped close behavior hides it.
const recreate = process.argv.includes('--recreate')
const userData = await realpath(await mkdtemp(join(tmpdir(), 'openyap-perf-main-')))

process.env.OPENYAP_BACKGROUND = '1'
delete process.env.OPENYAP_E2E_VISIBLE

const server = await providerServer('openai-compatible')
let app
const times = []

try {
  app = await launch(userData)

  const page = await windowByTitle(app, 'OpenYap')

  await configureCompatible(page, server.url, 'main-window-perf-1234', ['Transcription'])

  await app.evaluate(({ Tray }) => {
    const set = Tray.prototype.setContextMenu

    Tray.prototype.setContextMenu = function (menu) {
      Reflect.set(globalThis, 'perfTrayMenu', menu)

      return set.call(this, menu)
    }
  })

  const pill = await windowByTitle(app, 'OpenYap Pill')

  await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
  await pill.getByRole('button', { name: 'Cancel recording', exact: true }).click()
  await expect(pill.locator('.capsule')).toHaveAttribute('data-presentation', 'idle')

  console.log(
    `Built app; OPENYAP_BACKGROUND=1; ${recreate ? 'recreated' : 'hidden'} main window; 20 tray opens; limit 300 ms for every open.`,
  )

  console.log(
    'Interval: main performance.mark at entry to the tray History handler, through show, two renderer animation frames and capturePage completion with nonempty painted content. Includes renderer/compositor and IPC waits; excludes test click dispatch.',
  )

  for (let run = 0; run < 20; run++) {
    await app.evaluate(({ BrowserWindow }, recreate) => {
      const window = BrowserWindow.getAllWindows().find((window) => window.getTitle() === 'OpenYap')

      if (!window) throw new Error('Main window missing before close')
      if (recreate) window.destroy()
      else window.close()
    }, recreate)

    const timing = await app.evaluate(async ({ BrowserWindow, Menu }) => {
      const menu = Reflect.get(globalThis, 'perfTrayMenu')

      if (!(menu instanceof Menu)) throw new Error('Tray menu missing')

      const item = menu.getMenuItemById('history')

      if (!item) throw new Error('History tray item missing')

      performance.clearMarks('openyap:main-window:open')
      item.click()

      const window = BrowserWindow.getAllWindows().find((window) => window.getTitle() === 'OpenYap')

      if (!window) throw new Error('Tray did not create a main window')
      if (window.webContents.isLoadingMainFrame())
        await new Promise((resolve) => window.webContents.once('did-finish-load', resolve))

      await window.webContents.executeJavaScript(
        'new Promise(resolve => { const painted = () => { if (!document.querySelector("main h1")) return; observer.disconnect(); requestAnimationFrame(() => requestAnimationFrame(resolve)) }; const observer = new MutationObserver(painted); observer.observe(document, { childList: true, subtree: true }); painted() })',
      )

      const heading = await window.webContents.executeJavaScript(
        'document.querySelector("main h1")?.textContent',
      )

      const capture = await window.webContents.capturePage(undefined, { stayHidden: true })

      performance.mark('openyap:main-window:painted')

      const start = performance.getEntriesByName('openyap:main-window:open').at(-1)
      const end = performance.getEntriesByName('openyap:main-window:painted').at(-1)

      if (!start || !end || !window.isVisible() || capture.isEmpty() || !heading)
        throw new Error('Window was not visible with painted page content')
      if (BrowserWindow.getFocusedWindow() !== null)
        throw new Error('Background measurement took focus')

      return { ms: end.startTime - start.startTime, heading, size: capture.getSize() }
    })

    times.push(timing.ms)

    console.log(
      `Open ${run + 1}/20: ${timing.ms.toFixed(2)} ms; ${timing.heading}; ${timing.size.width}x${timing.size.height}`,
    )
  }

  const sorted = [...times].sort((a, b) => a - b)

  console.log(
    `Main window ms: ${JSON.stringify({ median: (sorted[9] + sorted[10]) / 2, min: sorted[0], max: sorted.at(-1) })}; painted opens=${times.length}/20; failures=${times.filter((ms) => ms < 0 || ms > 300).length}`,
  )

  if (times.some((ms) => ms < 0 || ms > 300)) process.exitCode = 1
} finally {
  if (app) await app.close()

  await server.close()
  await rm(userData, { recursive: true, force: true })
}
