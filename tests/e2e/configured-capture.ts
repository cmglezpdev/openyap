import { expect } from '@playwright/test'
import { providerServer } from '@main/providers/test-server'
import { cleanup, launch, windowByTitle } from './helpers'
import { configureCompatible, restoreClipboard, saveClipboard } from './provider-helpers'

export async function configuredCapture(
  userData: string,
  fakeMicrophone = true,
  fakeUi = true,
  delay = 0,
) {
  const server = await providerServer('openai-compatible', { delay })
  const app = await launch(userData, fakeMicrophone, fakeUi)
  const clipboard = await saveClipboard(app)

  try {
    await configureCompatible(
      await windowByTitle(app, 'OpenYap'),
      server.url,
      'pill-fixture-key-1234',
    )
  } catch (error) {
    await cleanup(app, userData)
    await server.close()
    throw error
  }

  return {
    app,
    async close(current = app): Promise<void> {
      try {
        const pill = await windowByTitle(current, 'OpenYap Pill')

        await pill.evaluate(() => {
          window.openyap.cancel()
        })

        await expect(pill.locator('[data-session-id]')).toHaveCount(0, { timeout: 12_000 })
      } finally {
        try {
          await restoreClipboard(current, clipboard)
        } finally {
          await cleanup(current, userData)
          await server.close()
        }
      }
    },
  }
}
