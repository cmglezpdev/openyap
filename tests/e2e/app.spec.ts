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
