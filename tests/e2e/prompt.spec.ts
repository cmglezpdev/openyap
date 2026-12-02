import { captureEvidence } from './evidence'
import { expect, test } from '@playwright/test'
import { providerServer } from '@main/providers/test-server'
import { defaultCleanupPrompt } from '@shared/settings'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { configureCompatible, restoreClipboard, saveClipboard } from './provider-helpers'
import { dictate, navigate } from './p8-helpers'

test('prompt drafts survive navigation, save and reach cleanup; reset uses the shared default', async () => {
  const userData = await temporaryUserData()
  const server = await providerServer('openai-compatible')
  const app = await launch(userData)
  const clipboard = await saveClipboard(app)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await configureCompatible(page, server.url, 'prompt-fixture-1234')
    await navigate(page, 'Cleanup')
    await page.getByRole('tab', { name: 'Prompt and test', exact: true }).click()

    const state = page.getByRole('status', { name: 'Prompt state' })

    await page
      .getByLabel('Cleanup prompt', { exact: true })
      .fill('Use short sentences and preserve OpenYap.')

    await expect(state).toHaveText('Unsaved')
    await captureEvidence(page, 'p8-prompt.png')
    await navigate(page, 'History')
    await navigate(page, 'Cleanup')

    await expect(page.getByLabel('Cleanup prompt', { exact: true })).toHaveValue(
      'Use short sentences and preserve OpenYap.',
    )

    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(state).toHaveText('Saved')
    await dictate(await windowByTitle(app, 'OpenYap Pill'))

    await expect
      .poll(
        () =>
          server.requests.filter((request) => request.path.endsWith('/chat/completions')).length,
      )
      .toBe(1)

    expect(
      server.requests.find((request) => request.path.endsWith('/chat/completions'))?.body,
    ).toContain('Use short sentences and preserve OpenYap.')

    await page.reload()

    await expect(
      page.getByRole('heading', { name: 'Cleanup', exact: true, level: 1 }),
    ).toBeVisible()

    await page.getByRole('tab', { name: 'Prompt and test', exact: true }).click()

    await expect(page.getByLabel('Cleanup prompt', { exact: true })).toHaveValue(
      'Use short sentences and preserve OpenYap.',
    )

    await page.getByRole('button', { name: 'Reset to default', exact: true }).click()

    await expect(page.getByLabel('Cleanup prompt', { exact: true })).toHaveValue(
      defaultCleanupPrompt,
    )

    await page.getByLabel('Cleanup prompt', { exact: true }).fill('  ')
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
  } finally {
    await restoreClipboard(app, clipboard)
    await cleanup(app, userData)
    await server.close()
  }
})

test('Undo of a reset that was saved brings the custom prompt back', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Cleanup')
    await page.getByRole('tab', { name: 'Prompt and test', exact: true }).click()

    const editor = page.getByLabel('Cleanup prompt', { exact: true })
    const state = page.getByRole('status', { name: 'Prompt state' })
    const save = page.getByRole('button', { name: 'Save', exact: true })

    await editor.fill('My own prompt')
    await save.click()
    await expect(state).toHaveText('Saved')
    await page.getByRole('button', { name: 'Reset to default', exact: true }).click()
    await save.click()
    await expect(state).toHaveText('Saved')
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    await expect(editor).toHaveValue('My own prompt')
    await expect(state).toHaveText('Unsaved')
  } finally {
    await cleanup(app, userData)
  }
})
