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

    const card = page.getByRole('region', { name: 'Hotkeys', exact: true })
    const toggle = card.getByRole('group', { name: 'Toggle' })
    const hold = card.getByRole('group', { name: 'Hold' })

    await expect(toggle.getByTestId('toggle-shortcut')).toHaveAccessibleName(/Option \+ D/)
    await expect(hold.getByTestId('hold-shortcut')).toHaveAccessibleName(/Right Option/)

    await toggle.getByTestId('toggle-shortcut').click()
    await expect(toggle.getByTestId('toggle-shortcut')).toHaveText('Press keys')
    await page.keyboard.press('KeyL')
    await expect(toggle.getByRole('alert')).toContainText('modifier')
    await page.keyboard.press('Escape')
    await expect(toggle.getByTestId('toggle-shortcut')).toHaveAccessibleName(/Option \+ D/)

    await toggle.getByTestId('toggle-shortcut').click()
    await expect(toggle.getByTestId('toggle-shortcut')).toHaveText('Press keys')
    await page.keyboard.press('Alt+Shift+KeyL')
    await expect(toggle.getByTestId('toggle-shortcut')).toHaveAccessibleName(/Option \+ Shift \+ L/)

    await hold.getByTestId('hold-shortcut').click()
    await expect(hold.getByTestId('hold-shortcut')).toHaveText('Press keys')
    await page.keyboard.press('Alt+Shift+KeyL')

    await expect(hold.getByRole('alert')).toHaveText(
      'Toggle and Hold cannot use the same shortcut.',
    )

    await expect(hold.getByTestId('hold-shortcut')).toHaveAccessibleName(/Right Option/)
    await expect(toggle.getByTestId('toggle-shortcut')).toHaveAccessibleName(/Option \+ Shift \+ L/)
    await captureEvidence(page, 'p6-settings.png', { fullPage: true })

    await hold.getByTestId('hold-shortcut').click()
    await expect(hold.getByTestId('hold-shortcut')).toHaveText('Press keys')
    await page.keyboard.down('ControlRight')
    await page.keyboard.up('ControlRight')
    await expect(hold.getByTestId('hold-shortcut')).toHaveAccessibleName(/Right Control/)
    await expect(hold.getByRole('alert')).toHaveCount(0)

    await page.reload()
    await expect(toggle.getByTestId('toggle-shortcut')).toHaveAccessibleName(/Option \+ Shift \+ L/)
    await expect(hold.getByTestId('hold-shortcut')).toHaveAccessibleName(/Right Control/)

    expect(JSON.parse(await readFile(join(userData, 'settings.json'), 'utf8')).hotkeys).toEqual({
      toggle: { kind: 'chord', keyCode: 37, modifiers: ['option', 'shift'] },
      hold: { kind: 'modifier', keyCode: 62 },
      cancel: { kind: 'chord', keyCode: 53, modifiers: [] },
    })

    await hold.getByRole('button', { name: 'Clear Hold', exact: true }).click()
    await expect(hold.getByTestId('hold-shortcut')).toHaveText('Not set')
    await card.getByRole('button', { name: 'Reset to defaults' }).click()
    await expect(toggle.getByTestId('toggle-shortcut')).toHaveAccessibleName(/Option \+ D/)
    await expect(hold.getByTestId('hold-shortcut')).toHaveAccessibleName(/Right Option/)
  } finally {
    await cleanup(app, userData)
  }
})

test('a click outside cancels the shortcut recorder, so typing does not become the hotkey', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Settings')

    const shortcut = page.getByTestId('toggle-shortcut')

    await shortcut.click()
    await expect(shortcut).toHaveText('Press keys')
    await page.getByRole('switch', { name: 'Pause media while recording' }).click()
    await page.keyboard.press('Shift+KeyA')
    await expect(shortcut).toHaveAccessibleName(/Option \+ D/)
  } finally {
    await cleanup(app, userData)
  }
})

test('the hotkey notice follows Accessibility permission while Settings stays open', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Settings')

    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('openyap:app:getAccessibility')
      ipcMain.handle('openyap:app:getAccessibility', () => ({ ok: true, value: 'denied' }))
    })

    const hotkeys = page.getByRole('region', { name: 'Hotkeys', exact: true })

    await expect(
      hotkeys.getByText('Hotkeys and pasting need Accessibility permission.'),
    ).toBeVisible()

    await expect(hotkeys.getByRole('button', { name: 'Allow Accessibility' })).toBeVisible()

    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('openyap:app:getAccessibility')
      ipcMain.handle('openyap:app:getAccessibility', () => ({ ok: true, value: 'granted' }))
    })

    await expect(hotkeys.getByRole('button', { name: 'Allow Accessibility' })).toHaveCount(0)
  } finally {
    await cleanup(app, userData)
  }
})
