import { expect, test } from '@playwright/test'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { captureEvidence } from './evidence'
import { providerServer } from '@main/providers/test-server'
import { navigate } from './p8-helpers'
import { configureCompatible } from './provider-helpers'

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

    await app.evaluate(() => {
      process.env.OPENYAP_ACCESSIBILITY = 'granted'
    })

    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
    await expect(page.getByText('Let OpenYap paste where you type')).toHaveCount(0)
  } finally {
    await cleanup(app, userData)
  }
})

test('losing Accessibility later keeps History and unsaved drafts, also after a restart', async () => {
  const userData = await temporaryUserData()
  const server = await providerServer('openai-compatible')
  let app = await launch(userData)

  try {
    let page = await windowByTitle(app, 'OpenYap')

    await configureCompatible(page, server.url, 'access-fixture-1234', ['Transcription'])
    await navigate(page, 'Dictionary')
    await page.getByLabel('Word', { exact: true }).fill('unsaved draft')

    await app.evaluate(() => {
      process.env.OPENYAP_ACCESSIBILITY = 'denied'
    })

    const banner = page.getByText('OpenYap cannot paste without Accessibility permission.', {
      exact: false,
    })

    await expect(banner).toBeVisible()
    await expect(page.getByLabel('Word', { exact: true })).toHaveValue('unsaved draft')
    await captureEvidence(page, 'p8-accessibility-lost.png')
    await navigate(page, 'History')

    await app.evaluate(() => {
      process.env.OPENYAP_ACCESSIBILITY = 'granted'
    })

    await expect(banner).toHaveCount(0)
    await app.close()
    app = await launch(userData, true, true, [], { OPENYAP_ACCESSIBILITY: 'denied' })
    page = await windowByTitle(app, 'OpenYap')
    await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible()
    await expect(page.getByText('Let OpenYap paste where you type')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Allow Accessibility' })).toBeVisible()
  } finally {
    await cleanup(app, userData)
    await server.close()
  }
})
