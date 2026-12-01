import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { navigate } from './p8-helpers'
import { captureEvidence } from './evidence'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'

test('the shortcut recorder rebinds both hotkeys, rejects a conflict, cancels on Escape and survives a reload', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Settings')

    const card = page.locator('[data-slot="card"][aria-label="Hotkeys"]')
    const toggle = card.getByRole('group', { name: 'Toggle' })
    const hold = card.getByRole('group', { name: 'Hold' })

    await expect(toggle.getByTestId('toggle-shortcut')).toHaveText('Option + D')
    await expect(hold.getByTestId('hold-shortcut')).toHaveText('Right Option')

    await toggle.getByRole('button', { name: 'Record', exact: true }).click()
    await expect(toggle.getByTestId('toggle-shortcut')).toHaveText('Press keys…')
    await page.keyboard.press('KeyL')
    await expect(toggle.getByRole('alert')).toContainText('modifier')
    await page.keyboard.press('Escape')
    await expect(toggle.getByTestId('toggle-shortcut')).toHaveText('Option + D')

    await toggle.getByRole('button', { name: 'Record', exact: true }).click()
    await expect(toggle.getByTestId('toggle-shortcut')).toHaveText('Press keys…')
    await page.keyboard.press('Alt+Shift+KeyL')
    await expect(toggle.getByTestId('toggle-shortcut')).toHaveText('Option + Shift + L')

    await hold.getByRole('button', { name: 'Record', exact: true }).click()
    await expect(hold.getByTestId('hold-shortcut')).toHaveText('Press keys…')
    await page.keyboard.press('Alt+Shift+KeyL')

    await expect(hold.getByRole('alert')).toHaveText(
      'Toggle and Hold cannot use the same shortcut.',
    )

    await expect(hold.getByTestId('hold-shortcut')).toHaveText('Right Option')
    await expect(toggle.getByTestId('toggle-shortcut')).toHaveText('Option + Shift + L')
    await captureEvidence(page, 'p6-settings.png', { fullPage: true })

    await hold.getByRole('button', { name: 'Record', exact: true }).click()
    await expect(hold.getByTestId('hold-shortcut')).toHaveText('Press keys…')
    await page.keyboard.down('ControlRight')
    await page.keyboard.up('ControlRight')
    await expect(hold.getByTestId('hold-shortcut')).toHaveText('Right Control')
    await expect(hold.getByRole('alert')).toHaveCount(0)

    await page.reload()
    await expect(toggle.getByTestId('toggle-shortcut')).toHaveText('Option + Shift + L')
    await expect(hold.getByTestId('hold-shortcut')).toHaveText('Right Control')

    expect(JSON.parse(await readFile(join(userData, 'settings.json'), 'utf8')).hotkeys).toEqual({
      toggle: { kind: 'chord', keyCode: 37, modifiers: ['option', 'shift'] },
      hold: { kind: 'modifier', keyCode: 62 },
    })

    await hold.getByRole('button', { name: 'Clear', exact: true }).click()
    await expect(hold.getByTestId('hold-shortcut')).toHaveText('Not set')
  } finally {
    await cleanup(app, userData)
  }
})
