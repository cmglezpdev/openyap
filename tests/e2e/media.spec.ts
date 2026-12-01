import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { navigate } from './p8-helpers'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'

test('pause media defaults on, saves on change, and survives a reload', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Settings')

    const checkbox = page.getByRole('checkbox', { name: 'Pause media while recording' })

    await expect(checkbox).toBeChecked()
    await checkbox.uncheck()
    await expect(checkbox).toBeEnabled()

    expect(JSON.parse(await readFile(join(userData, 'settings.json'), 'utf8')).pauseMedia).toBe(
      false,
    )

    await page.reload()
    await expect(checkbox).not.toBeChecked()
    await checkbox.check()
    await expect(checkbox).toBeEnabled()

    expect(JSON.parse(await readFile(join(userData, 'settings.json'), 'utf8')).pauseMedia).toBe(
      true,
    )
  } finally {
    await cleanup(app, userData)
  }
})
