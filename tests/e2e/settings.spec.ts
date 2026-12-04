import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { navigate } from './p8-helpers'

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

test('open at login starts off, saves outside settings.json, and rereads macOS on focus', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Settings')

    const openAtLogin = page.getByRole('switch', { name: 'Open at login' })

    await expect(openAtLogin).not.toBeChecked()
    await openAtLogin.click()
    await expect(openAtLogin).toBeChecked()
    await page.reload()
    await expect(openAtLogin).toBeChecked()

    // The user turns OpenYap off in System Settings while the window shows the switch on.
    await page.evaluate(() => window.openyapApp.saveOpenAtLogin({ openAtLogin: false }))
    await expect(openAtLogin).toBeChecked()
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(openAtLogin).not.toBeChecked()

    expect(JSON.parse(await readFile(join(userData, 'settings.json'), 'utf8'))).not.toHaveProperty(
      'openAtLogin',
    )
  } finally {
    await cleanup(app, userData)
  }
})
