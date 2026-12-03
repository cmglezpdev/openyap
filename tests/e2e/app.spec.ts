import { openWorkspace } from './provider-helpers'
import { expect, test } from '@playwright/test'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'

test('the built app opens a dark OpenYap window', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const window = await windowByTitle(app, 'OpenYap')

    await expect(window.locator('main')).toBeVisible()
    await expect(window.locator('body')).toHaveCSS('background-color', 'rgb(21, 21, 21)')

    await expect
      .poll(() =>
        app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()
            .find((window) => window.getTitle() === 'OpenYap')
            ?.isVisible(),
        ),
      )
      .toBe(true)

    const screenshot = test.info().outputPath('openyap.png')

    await window.screenshot({ path: screenshot })
    await test.info().attach('OpenYap window', { path: screenshot, contentType: 'image/png' })
  } finally {
    await cleanup(app, userData)
  }
})

test('one quit request from macOS ends the process on a first run', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    await windowByTitle(app, 'OpenYap')

    const exited = new Promise<boolean>((resolve) => {
      app.process().once('exit', () => resolve(true))
    })

    // SIGTERM starts the quit outside JavaScript, as the Dock, a logout and install.sh do.
    app.process().kill('SIGTERM')

    const waited = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 5000))

    expect(await Promise.race([exited, waited])).toBe(true)
  } finally {
    await cleanup(app, userData)
  }
})

test('closing hides the main window and activating shows the same page while the pill stays open', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const window = await windowByTitle(app, 'OpenYap')

    await openWorkspace(window)
    await window.getByRole('link', { name: 'API keys', exact: true }).click()

    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find((window) => window.getTitle() === 'OpenYap')
        ?.close()
    })

    const titles = () =>
      app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .map((window) => window.getTitle())
          .sort(),
      )

    await expect.poll(titles).toEqual(['OpenYap', 'OpenYap Pill'])

    await expect
      .poll(() =>
        app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()
            .find((window) => window.getTitle() === 'OpenYap')
            ?.isVisible(),
        ),
      )
      .toBe(false)

    await app.evaluate(({ app }) => {
      app.emit('activate')
    })

    await expect.poll(titles).toEqual(['OpenYap', 'OpenYap Pill'])

    const reopened = await windowByTitle(app, 'OpenYap')

    await expect(reopened.getByRole('heading', { name: 'API keys', exact: true })).toBeVisible()

    await expect
      .poll(() =>
        app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()
            .find((window) => window.getTitle() === 'OpenYap')
            ?.isVisible(),
        ),
      )
      .toBe(true)

    expect(await reopened.evaluate(() => globalThis.window.openyapApp.getSettings())).toMatchObject(
      {
        ok: true,
        value: { models: { transcription: { model: 'openai/whisper-1' }, cleanup: null } },
      },
    )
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
