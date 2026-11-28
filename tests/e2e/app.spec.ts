import { _electron, expect, test } from '@playwright/test'

test('the built app opens a dark OpenYap window', async () => {
  const testInfo = test.info()
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value
  }
  delete env.ELECTRON_RUN_AS_NODE
  delete env.ELECTRON_RENDERER_URL
  delete env.OPENYAP_PERF

  const app = await _electron.launch({ args: ['.'], env })
  try {
    const window = await app.firstWindow()
    await expect(window).toHaveTitle('OpenYap')
    await expect(window.locator('main')).toBeVisible()
    await expect(window.locator('body')).toHaveCSS('background-color', 'rgb(10, 10, 10)')
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
      return BrowserWindow.getAllWindows()[0]?.isVisible()
    })).toBe(true)

    const screenshot = testInfo.outputPath('openyap.png')
    await window.screenshot({ path: screenshot })
    await testInfo.attach('OpenYap window', { path: screenshot, contentType: 'image/png' })
  } finally {
    await app.close()
  }
})
