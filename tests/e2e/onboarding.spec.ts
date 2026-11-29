import { expect, test } from '@playwright/test'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { captureEvidence } from './evidence'

test('Accessibility onboarding requests permission and gives way to Settings when the grant appears', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData, true, true, [], { OPENYAP_ACCESSIBILITY: 'denied' })
  try {
    const page = await windowByTitle(app, 'OpenYap')
    await expect(page.getByText('Let OpenYap paste where you type')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'Allow Accessibility' }).click()
    await expect(page.getByRole('alert')).toHaveCount(0)
    await captureEvidence(page, 'p5-onboarding.png')
    await app.evaluate(() => { process.env.OPENYAP_ACCESSIBILITY = 'granted' })
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
    await expect(page.getByText('Let OpenYap paste where you type')).toHaveCount(0)
  } finally { await cleanup(app, userData) }
})
