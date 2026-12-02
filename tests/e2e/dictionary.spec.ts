import { captureEvidence } from './evidence'
import { expect, test } from '@playwright/test'
import { providerServer } from '@main/providers/test-server'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { configureCompatible, restoreClipboard, saveClipboard } from './provider-helpers'
import { dictate, navigate } from './p8-helpers'

test('dictionary Enter adds, duplicate refuses, and saved words reach the provider', async () => {
  const userData = await temporaryUserData()
  const server = await providerServer('openai-compatible')
  const app = await launch(userData)
  const clipboard = await saveClipboard(app)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await configureCompatible(page, server.url, 'dictionary-fixture-1234')
    await navigate(page, 'Dictionary')
    await page.getByLabel('Word', { exact: true }).fill('OpenYap')
    await page.getByLabel('Word', { exact: true }).press('Enter')
    await expect(page.getByRole('button', { name: 'Remove OpenYap', exact: true })).toBeVisible()
    await expect(page.getByLabel('Word', { exact: true })).toHaveValue('')
    await page.getByLabel('Word', { exact: true }).fill(' OpenYap ')
    await page.getByRole('button', { name: 'Add word', exact: true }).click()
    await expect(page.getByRole('alert')).toHaveText('This word is already in your dictionary')
    await captureEvidence(page, 'p8-dictionary.png')
    await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1)
    await dictate(await windowByTitle(app, 'OpenYap Pill'))

    await expect
      .poll(
        () =>
          server.requests.filter((request) => request.path.endsWith('/chat/completions')).length,
      )
      .toBe(1)

    expect(
      server.requests.find((request) => request.path.endsWith('/chat/completions'))?.body,
    ).toContain('OpenYap')

    await page.reload()
    await page.getByRole('button', { name: 'Remove OpenYap', exact: true }).click()
    await expect(page.getByText('Your dictionary is empty.', { exact: true })).toBeVisible()

    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('openyap:app:saveDictionary')

      ipcMain.handle('openyap:app:saveDictionary', () => ({
        ok: false,
        error: 'Settings disk is read-only',
      }))
    })

    await page.getByLabel('Word', { exact: true }).fill('UnsavedWord')
    await page.getByRole('button', { name: 'Add word', exact: true }).click()
    await expect(page.getByRole('alert')).toHaveText('Settings disk is read-only')
    await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(0)
    await expect(page.getByLabel('Word', { exact: true })).toHaveValue('UnsavedWord')
  } finally {
    await restoreClipboard(app, clipboard)
    await cleanup(app, userData)
    await server.close()
  }
})
