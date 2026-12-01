import { writeFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { providerServer } from '@main/providers/test-server'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { configureCompatible } from './provider-helpers'
import { navigate } from './p8-helpers'

test('an unbound legacy key is not offered and can be replaced while Save and Clear succeed', async () => {
  const userData = await temporaryUserData()
  const ref = crypto.randomUUID()

  await writeFile(
    join(userData, 'secrets.json'),
    JSON.stringify({ [ref]: Buffer.from('unreadable').toString('base64') }),
  )

  const server = await providerServer('openai-compatible')
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Speech to text')

    const card = page.locator('[data-slot="card"][aria-label="Transcription"]')

    await expect(card.getByLabel('Stored key', { exact: true }).locator('option')).toHaveCount(1)

    await expect(
      card.getByLabel('Stored key', { exact: true }).locator(`option[value="${ref}"]`),
    ).toHaveCount(0)

    await configureCompatible(page, server.url, 'replacement-fixture-1234', ['Transcription'])
    await card.getByRole('button', { name: 'Clear', exact: true }).click()
    await expect(card.getByRole('status')).toHaveText('Cleared')
  } finally {
    await cleanup(app, userData)
    await server.close()
  }
})

test('source edits clear the key selection and incomplete base URLs show an inline explanation', async () => {
  const userData = await temporaryUserData()
  const server = await providerServer('openai-compatible')
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Speech to text')

    await configureCompatible(page, server.url, 'source-fixture-key-1234', ['Transcription'])

    const card = page.locator('[data-slot="card"][aria-label="Transcription"]')
    const stored = card.getByLabel('Stored key', { exact: true })
    const base = card.getByLabel('Base URL', { exact: true })

    await base.fill('localhost:11434/v1')
    await expect(stored).toHaveValue('')
    await expect(base).toHaveAttribute('aria-invalid', 'true')
    await expect(card.getByRole('status')).toContainText('Enter a full URL starting with https://')
    await expect(card.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
    await expect(stored.locator('option')).toHaveCount(1)
    await expect(card.getByRole('button', { name: 'Add key', exact: true })).toBeDisabled()
    await base.fill(server.url)
    await expect(stored).toHaveValue('')
    await expect(base).toHaveAttribute('aria-invalid', 'false')
    await stored.selectOption({ label: '••••1234' })
    await card.getByLabel('Provider', { exact: true }).selectOption('gateway')
    await expect(stored).toHaveValue('')
    await expect(card.getByRole('button', { name: 'Load models', exact: true })).toBeDisabled()
  } finally {
    await cleanup(app, userData)
    await server.close()
  }
})

test('theme radios select with arrows, render each theme, and persist after reload', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Settings')

    const theme = page.getByRole('radiogroup', { name: 'Theme', exact: true })

    await expect(theme.getByRole('radio', { name: 'Gradient' })).toBeChecked()
    await theme.getByRole('radio', { name: 'Gradient' }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(theme.getByRole('radio', { name: 'Graphite' })).toBeChecked()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'graphite')
    await expect(theme.getByRole('radio')).toHaveCount(3)

    const backgrounds = await theme
      .locator('[data-theme]')
      .evaluateAll((tiles) =>
        tiles.map(
          (tile) => getComputedStyle(tile).backgroundImage + getComputedStyle(tile).backgroundColor,
        ),
      )

    expect(new Set(backgrounds).size).toBe(3)
    await page.reload()
    await expect(theme.getByRole('radio', { name: 'Graphite' })).toBeChecked()

    expect(JSON.parse(await readFile(join(userData, 'settings.json'), 'utf8')).theme).toBe(
      'graphite',
    )
  } finally {
    await cleanup(app, userData)
  }
})

test('failed settings saves show a toast and retain the saved theme, sound and media choice', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Settings')

    await app.evaluate(({ ipcMain }) => {
      for (const name of ['saveTheme', 'saveRecordingSound', 'savePauseMedia']) {
        ipcMain.removeHandler(`openyap:app:${name}`)

        ipcMain.handle(`openyap:app:${name}`, () => ({
          ok: false,
          error: 'Settings disk is unavailable',
        }))
      }
    })

    await page.getByRole('radio', { name: 'Noise', exact: true }).click()
    await expect(page.getByText('Settings disk is unavailable', { exact: true })).toBeVisible()
    await expect(page.getByRole('radio', { name: 'Gradient', exact: true })).toBeChecked()
    await page.getByRole('radio', { name: 'Chime', exact: true }).click()
    await expect(page.getByRole('radio', { name: 'Felt', exact: true })).toBeChecked()

    const media = page.getByRole('switch', { name: 'Pause media while recording' })

    await media.click()
    await expect(media).toBeChecked()
    await page.reload()
    await expect(page.getByRole('radio', { name: 'Gradient', exact: true })).toBeChecked()
    await expect(page.getByRole('radio', { name: 'Felt', exact: true })).toBeChecked()
    await expect(media).toBeChecked()
  } finally {
    await cleanup(app, userData)
  }
})
