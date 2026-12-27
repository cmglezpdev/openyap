import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'

test('the built app opens an OpenYap window', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const window = await windowByTitle(app, 'OpenYap')

    await expect(window.locator('main')).toBeVisible()

    await expect
      .poll(() =>
        app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()
            .find((window) => window.getTitle() === 'OpenYap')
            ?.isVisible(),
        ),
      )
      .toBe(true)
  } finally {
    await cleanup(app, userData)
  }
})

test('one quit request from macOS ends the process on a first run', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    await windowByTitle(app, 'OpenYap')

    const child = app.process()

    // SIGTERM starts the quit outside JavaScript, as the Dock, a logout and install.sh do.
    child.kill('SIGTERM')
    await expect.poll(() => child.exitCode, { timeout: 5000 }).toBe(0)
  } finally {
    await cleanup(app, userData)
  }
})

test('the packaged Settings CSP blocks inline scripts and renderer network access', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    const policy = await page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute('content')

    expect(policy).toContain("script-src 'self'")
    expect(policy).toContain("connect-src 'self';")
    expect(policy).not.toContain('ws:')

    const blocked = await page.evaluate(async () => {
      const script = document.createElement('script')

      script.textContent = 'window.inlineScriptRan = true'
      document.body.append(script)

      const networkBlocked = await fetch('http://127.0.0.1:1/private').then(
        () => false,
        () => true,
      )

      return { inlineBlocked: !Reflect.get(window, 'inlineScriptRan'), networkBlocked }
    })

    expect(blocked).toEqual({ inlineBlocked: true, networkBlocked: true })
  } finally {
    await cleanup(app, userData)
  }
})

test('permission handlers allow audio in both windows and deny the camera', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData, false)

  try {
    const pill = await windowByTitle(app, 'OpenYap Pill')
    const main = await windowByTitle(app, 'OpenYap')

    expect(await main.evaluate(() => typeof window.openyap)).toBe('undefined')
    expect(await pill.evaluate(() => typeof window.openyapApp)).toBe('undefined')
    expect(await app.evaluate(({ app }) => app.commandLine.hasSwitch('no-sandbox'))).toBe(false)

    // Electron reports `sandboxed` only on macOS and Windows.
    if (process.platform === 'darwin')
      expect(
        await app.evaluate(({ app, BrowserWindow }) => {
          const pid = BrowserWindow.getAllWindows()
            .find((window) => window.getTitle() === 'OpenYap Pill')
            ?.webContents.getOSProcessId()

          return app.getAppMetrics().find((metric) => metric.pid === pid)?.sandboxed
        }),
      ).toBe(true)

    const request = (page: Page, constraints: MediaStreamConstraints) =>
      page.evaluate(async (wanted) => {
        try {
          const stream = await navigator.mediaDevices.getUserMedia(wanted)

          stream.getTracks().forEach((track) => {
            track.stop()
          })

          return 'granted'
        } catch (error) {
          return error instanceof DOMException ? error.name : 'unknown'
        }
      }, constraints)

    for (const page of [pill, main]) {
      expect(await request(page, { video: true })).toBe('NotAllowedError')
      expect(await request(page, { audio: true, video: true })).toBe('NotAllowedError')
      expect(await request(page, { audio: true })).toBe('granted')
    }
  } finally {
    await cleanup(app, userData)
  }
})
