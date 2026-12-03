import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { audioAudible, cleanup, launch, observe, temporaryUserData, windowByTitle } from './helpers'
import { captureEvidence } from './evidence'
import { providerServer } from '@main/providers/test-server'
import { navigate } from './p8-helpers'
import { configureCompatible, restoreClipboard, saveClipboard } from './provider-helpers'

async function intro(page: Page) {
  await expect(page.getByRole('heading', { name: 'Talk, and it types.' })).toBeVisible()
  await page.getByRole('tab', { name: 'Your own key', exact: true }).click()
  await page.getByRole('button', { name: 'Set up OpenYap', exact: true }).click()
}

test('onboarding detects permission changes live and requires a key and model before a real dictation', async () => {
  const userData = await temporaryUserData()
  const server = await providerServer('openai-compatible')

  const app = await launch(userData, true, true, [], {
    OPENYAP_ACCESSIBILITY: 'denied',
    OPENYAP_MICROPHONE: 'not-determined',
  })

  const clipboard = await saveClipboard(app)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await page.evaluate(() => {
      const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)

      navigator.mediaDevices.getUserMedia = async (constraints) => {
        const stream = await getUserMedia(constraints)

        Reflect.set(window, 'onboardingMicrophoneTracks', stream.getTracks())

        return stream
      }
    })

    await intro(page)

    const checklist = page.getByRole('navigation', { name: 'Setup checklist' })

    await expect(checklist.getByRole('button', { name: 'Microphone Not asked' })).toBeVisible()
    await expect(checklist.getByRole('button', { name: 'First dictation Locked' })).toBeDisabled()
    await page.getByRole('button', { name: 'Allow microphone', exact: true }).click()

    await app.evaluate(() => {
      process.env.OPENYAP_MICROPHONE = 'denied'
    })

    await expect(checklist.getByRole('button', { name: 'Microphone Denied' })).toBeVisible()

    await expect(
      page.getByText('System Settings → Privacy & Security → Microphone.', { exact: false }),
    ).toBeVisible()

    await page.getByRole('button', { name: 'Open Microphone settings' }).click()

    await app.evaluate(() => {
      process.env.OPENYAP_MICROPHONE = 'granted'
    })

    await expect(checklist.getByRole('button', { name: 'Microphone Done' })).toBeVisible()
    await expect(page.getByRole('progressbar', { name: 'Microphone level' })).toBeVisible()

    await expect
      .poll(() =>
        page.getByRole('progressbar', { name: 'Microphone level' }).getAttribute('aria-valuenow'),
      )
      .not.toBe('0')

    await page.getByRole('button', { name: 'Continue', exact: true }).click()

    await expect
      .poll(() =>
        page.evaluate(() => {
          const tracks = Reflect.get(window, 'onboardingMicrophoneTracks')

          return (
            Array.isArray(tracks) &&
            tracks.length > 0 &&
            tracks.every(
              (track) => track instanceof MediaStreamTrack && track.readyState === 'ended',
            )
          )
        }),
      )
      .toBe(true)

    await page.getByRole('button', { name: 'Allow Accessibility', exact: true }).click()
    await expect(checklist.getByRole('button', { name: 'Accessibility Waiting' })).toBeVisible()

    await app.evaluate(() => {
      process.env.OPENYAP_ACCESSIBILITY = 'granted'
    })

    await expect(checklist.getByRole('button', { name: 'Accessibility Done' })).toBeVisible()
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'API key', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeDisabled()
    await page.getByRole('button', { name: 'OpenAI-compatible', exact: true }).click()
    await page.getByLabel('Name', { exact: true }).fill('Onboarding key')
    await page.getByLabel('API key', { exact: true }).fill('onboarding-fixture-1234')
    await page.getByLabel('Base URL', { exact: true }).fill(server.url)
    await page.getByRole('button', { name: 'Add key', exact: true }).click()
    await expect(checklist.getByRole('button', { name: 'API key Done' })).toBeVisible()
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeDisabled()

    await page
      .getByRole('radio', { name: 'whisper-1, OpenAI, No price listed', exact: true })
      .click()

    await expect(checklist.getByRole('button', { name: 'Models Done' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Models', exact: true })).toBeVisible()
    await page.getByRole('tab', { name: 'Cleanup, optional', exact: true }).click()
    await page.getByRole('radio', { name: 'Cleanup, Other, No price listed', exact: true }).click()
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await expect(page.getByLabel('Your first dictation')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Finish setup', exact: true })).toBeDisabled()
    await page.getByRole('button', { name: 'Start / stop dictation', exact: true }).click()

    const pill = await windowByTitle(app, 'OpenYap Pill')

    await observe(pill)
    await expect(pill.locator('.capsule')).toHaveAttribute('data-presentation', 'recording')
    await audioAudible(pill)
    await page.getByRole('button', { name: 'Start / stop dictation', exact: true }).click()

    await expect
      .poll(() => server.requests.filter(({ method }) => method === 'POST').length)
      .toBe(2)

    await expect
      .poll(() =>
        pill.evaluate(() =>
          Reflect.get(window, 'observations').some(
            (item: { state: string }) => item.state === 'delivered',
          ),
        ),
      )
      .toBe(true)

    // Hidden tests replace the paste keystroke with clipboard-only delivery.
    await expect(page.getByLabel('Your first dictation')).toHaveValue('')
    await page.getByRole('button', { name: 'Skip for now', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible()
    await expect(page.getByRole('list', { name: 'Dictations' })).toContainText('Hello OpenYap.')
    await page.reload()
    await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible()
  } finally {
    await restoreClipboard(app, clipboard)
    await cleanup(app, userData)
    await server.close()
  }
})

test('permissions are optional, while a missing model keeps setup open', async () => {
  const userData = await temporaryUserData()

  const app = await launch(userData, true, true, [], {
    OPENYAP_ACCESSIBILITY: 'denied',
    OPENYAP_MICROPHONE: 'restricted',
  })

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await intro(page)
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'API key', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeDisabled()
    await page.getByRole('button', { name: 'Models Required', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeDisabled()

    await expect(
      page.getByRole('button', { name: 'First dictation Locked', exact: true }),
    ).toBeDisabled()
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
    await navigate(page, 'History')
    await page.getByLabel('Search dictations').fill('unsaved draft')

    await app.evaluate(() => {
      process.env.OPENYAP_ACCESSIBILITY = 'denied'
    })

    const banner = page.getByText('OpenYap cannot paste without Accessibility permission.', {
      exact: false,
    })

    await expect(banner).toBeVisible()
    await expect(page.getByLabel('Search dictations')).toHaveValue('unsaved draft')
    await captureEvidence(page, 'p8-accessibility-lost.png')

    await app.evaluate(() => {
      process.env.OPENYAP_ACCESSIBILITY = 'granted'
    })

    await expect(banner).toHaveCount(0)
    await app.close()
    app = await launch(userData, true, true, [], { OPENYAP_ACCESSIBILITY: 'denied' })
    page = await windowByTitle(app, 'OpenYap')
    await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Allow Accessibility' })).toBeVisible()
  } finally {
    await cleanup(app, userData)
    await server.close()
  }
})
