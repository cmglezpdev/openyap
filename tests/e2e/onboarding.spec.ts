import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { audioAudible, cleanup, launch, observe, temporaryUserData, windowByTitle } from './helpers'
import { captureEvidence } from './evidence'
import { providerServer } from '@main/providers/test-server'
import { navigate } from './p8-helpers'
import { configureCompatible, restoreClipboard, saveClipboard } from './provider-helpers'

// The readyState of the microphone tracks the test opened last, such as 'live' or 'ended'.
const microphone = (page: Page) =>
  page.evaluate(() => {
    const tracks: unknown = Reflect.get(window, 'onboardingMicrophoneTracks')

    return Array.isArray(tracks)
      ? [...new Set(tracks.map((track: MediaStreamTrack) => track.readyState))].join()
      : ''
  })

// Background runs never hide the page, so the test sets what a hidden window reports.
const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)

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
        if (Reflect.get(window, 'onboardingMicrophoneFails')) {
          Reflect.set(window, 'onboardingMicrophoneFails', false)
          throw new DOMException('Could not start audio source', 'NotReadableError')
        }

        const stream = await getUserMedia(constraints)

        Reflect.set(window, 'onboardingMicrophoneTracks', stream.getTracks())

        return stream
      }
    })

    await intro(page)

    const checklist = page.getByRole('navigation', { name: 'Setup checklist' })

    await expect(checklist.getByRole('button', { name: 'Microphone Not asked' })).toBeVisible()
    await expect(checklist.getByRole('button', { name: 'First dictation Locked' })).toBeDisabled()

    // A failed request shows its error, and the next request that works clears it.
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('openyap:app:requestMicrophone')

      ipcMain.handle('openyap:app:requestMicrophone', () => ({
        ok: false,
        error: 'Microphone request failed',
      }))
    })

    await page.getByRole('button', { name: 'Allow microphone', exact: true }).click()
    await expect(page.getByRole('alert')).toHaveText('Microphone request failed')

    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('openyap:app:requestMicrophone')
      ipcMain.handle('openyap:app:requestMicrophone', () => ({ ok: true, value: false }))
    })

    await page.getByRole('button', { name: 'Allow microphone', exact: true }).click()
    await expect(page.getByRole('alert')).toHaveCount(0)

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

    // Closing the window hides it, and the microphone must not stay open behind it.
    await setHidden(page, true)
    await expect.poll(() => microphone(page)).toBe('ended')
    await setHidden(page, false)
    await expect.poll(() => microphone(page)).toBe('live')

    // A start that fails shows an error, and Try again starts over and clears it.
    const startError = page.getByText('The microphone could not start.', { exact: false })

    await setHidden(page, true)
    await page.evaluate(() => Reflect.set(window, 'onboardingMicrophoneFails', true))
    await setHidden(page, false)
    await expect(startError).toBeVisible()
    await page.getByRole('button', { name: 'Try again', exact: true }).click()
    await expect.poll(() => microphone(page)).toBe('live')
    await expect(startError).toBeHidden()
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await expect.poll(() => microphone(page)).toBe('ended')

    // A failed request leaves Denied, and its error outlives the next polls.
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('openyap:app:requestAccessibility')

      ipcMain.handle('openyap:app:requestAccessibility', () => ({
        ok: false,
        error: 'Accessibility request failed',
      }))
    })

    await page.getByRole('button', { name: 'Allow Accessibility', exact: true }).click()
    await expect(page.getByRole('alert')).toHaveText('Accessibility request failed')
    await expect(checklist.getByRole('button', { name: 'Accessibility Denied' })).toBeVisible()
    // Permissions are polled every 500 ms.
    await page.waitForTimeout(1500)
    await expect(page.getByRole('alert')).toHaveText('Accessibility request failed')

    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('openyap:app:requestAccessibility')
      ipcMain.handle('openyap:app:requestAccessibility', () => ({ ok: true, value: undefined }))
    })

    await page.getByRole('button', { name: 'Allow Accessibility', exact: true }).click()
    await expect(checklist.getByRole('button', { name: 'Accessibility Waiting' })).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)

    // Coming back to OpenYap without the grant ends the wait.
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(checklist.getByRole('button', { name: 'Accessibility Denied' })).toBeVisible()
    await page.getByRole('button', { name: 'Allow Accessibility', exact: true }).click()
    await expect(checklist.getByRole('button', { name: 'Accessibility Waiting' })).toBeVisible()

    await app.evaluate(() => {
      process.env.OPENYAP_ACCESSIBILITY = 'granted'
    })

    await expect(checklist.getByRole('button', { name: 'Accessibility Done' })).toBeVisible()

    // A grant ends the wait, so losing Accessibility again shows Denied.
    await app.evaluate(() => {
      process.env.OPENYAP_ACCESSIBILITY = 'denied'
    })

    await expect(checklist.getByRole('button', { name: 'Accessibility Denied' })).toBeVisible()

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

    // Manage keys opens the key step, and its links lead back, more than once.
    for (let round = 0; round < 2; round++) {
      await page.getByRole('button', { name: /^Key: Onboarding key/ }).click()
      await page.getByRole('option', { name: 'Manage keys' }).click()
      await expect(page.getByRole('heading', { name: 'API key', exact: true })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Actions for Onboarding key' })).toBeVisible()
      await page.getByRole('link', { name: 'Open Speech to text' }).click()
      await expect(page.getByRole('heading', { name: 'Models', exact: true })).toBeVisible()
    }

    // The key step adds a second key, and sending it to Cleanup opens the Cleanup tab.
    await checklist.getByRole('button', { name: 'API key Done' }).click()

    const add = page.getByRole('button', { name: 'Add key', exact: true })

    await expect(add).toBeVisible()
    await add.click()

    const form = page.getByRole('region', { name: 'New key' })

    await form.getByRole('button', { name: 'OpenAI-compatible', exact: true }).click()
    await form.getByLabel('Name', { exact: true }).fill('Cleanup key')
    await form.getByLabel('API key', { exact: true }).fill('onboarding-fixture-5678')
    await form.getByLabel('Base URL', { exact: true }).fill(server.url)
    await form.getByRole('button', { name: 'Add key', exact: true }).click()

    // Deleting an unused key offers its only way back in a toast, which setup must show.
    const actions = page.getByRole('button', { name: 'Actions for Cleanup key' })

    await actions.click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await expect(actions).toHaveCount(0)

    const deleted = page.locator('[data-sonner-toast]', { hasText: 'Cleanup key deleted' })

    await expect(deleted).toBeVisible()
    await deleted.getByRole('button', { name: 'Undo' }).click()
    await actions.click()
    await page.getByRole('menuitem', { name: 'Use for Cleanup' }).click()
    await expect(page.getByRole('heading', { name: 'Models', exact: true })).toBeVisible()

    const cleanupTab = page.getByRole('tab', { name: 'Cleanup, optional', exact: true })

    await expect(cleanupTab).toHaveAttribute('aria-selected', 'true')
    await page.getByRole('radio', { name: 'Cleanup, Other, No price listed', exact: true }).click()
    await page.getByRole('tab', { name: 'Speech to text', exact: true }).click()
    await checklist.getByRole('button', { name: 'API key Done' }).click()
    await page.getByRole('link', { name: 'Open Cleanup' }).click()
    await expect(cleanupTab).toHaveAttribute('aria-selected', 'true')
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

    // System Settings cannot lift a restriction, so setup offers no button for it.
    await expect(
      page.getByText('The administrator of this Mac blocks the microphone', { exact: false }),
    ).toBeVisible()

    await expect(page.getByRole('button', { name: 'Open Microphone settings' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'API key', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeDisabled()
    await page.getByRole('button', { name: 'Models Required', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeDisabled()

    await expect(
      page.getByRole('button', { name: 'First dictation Locked', exact: true }),
    ).toBeDisabled()

    // A link to a page setup has no step for leaves no hash behind.
    await page.evaluate(() => {
      location.hash = 'dictionary'
    })

    await expect.poll(() => page.evaluate(() => location.hash)).toBe('')

    // A window that opens on a page, such as after a renderer crash, starts setup on its step.
    await page.evaluate(() => history.replaceState(null, '', '#cleanup'))
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Models', exact: true })).toBeVisible()

    await expect(page.getByRole('tab', { name: 'Cleanup, optional', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    )

    expect(await page.evaluate(() => location.hash)).toBe('')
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
