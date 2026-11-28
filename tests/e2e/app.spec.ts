import { expect, test } from '@playwright/test'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'

test('the built app opens a dark OpenYap window', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)
  try {
    const window = await windowByTitle(app, 'OpenYap')
    await expect(window.locator('main')).toBeVisible()
    await expect(window.locator('body')).toHaveCSS('background-color', 'rgb(10, 10, 10)')
    await expect.poll(() => app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().find(window => window.getTitle() === 'OpenYap')?.isVisible(),
    )).toBe(true)
    const screenshot = test.info().outputPath('openyap.png')
    await window.screenshot({ path: screenshot })
    await test.info().attach('OpenYap window', { path: screenshot, contentType: 'image/png' })
  } finally {
    await cleanup(app, userData)
  }
})

test('activating the app reopens a closed main window while the pill stays open', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)
  try {
    const window = await windowByTitle(app, 'OpenYap')
    await window.close()
    const titles = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(window => window.getTitle()).sort())
    await expect.poll(titles).toEqual(['OpenYap Pill'])
    await app.evaluate(({ app }) => { app.emit('activate') })
    await expect.poll(titles).toEqual(['OpenYap', 'OpenYap Pill'])
    const reopened = await windowByTitle(app, 'OpenYap')
    expect(await reopened.evaluate(() => globalThis.window.openyapApp.getSettings())).toMatchObject({ ok: true, value: { models: { transcription: null, cleanup: null }, keys: [] } })
  } finally {
    await cleanup(app, userData)
  }
})
