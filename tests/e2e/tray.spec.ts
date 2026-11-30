import { expect, test } from '@playwright/test'
import type { ElectronApplication } from '@playwright/test'
import { providerServer } from '@main/providers/test-server'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { configureCompatible } from './provider-helpers'

export async function clickTray(app: ElectronApplication, id: string): Promise<void> {
  await app.evaluate(({ Menu }, id) => {
    const menu = Reflect.get(globalThis, 'testTrayMenu')

    if (!(menu instanceof Menu)) throw new Error('Tray menu was not captured')

    const item = menu.getMenuItemById(id)

    if (!item) throw new Error(`No tray item ${id}`)

    item.click()
  }, id)
}

test('tray uses the pill toggle, routes pages and shows live recording status', async () => {
  const userData = await temporaryUserData()
  const server = await providerServer('openai-compatible')
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await configureCompatible(page, server.url, 'tray-fixture-1234', ['Transcription'])

    await app.evaluate(({ Tray }) => {
      const set = Tray.prototype.setContextMenu

      Tray.prototype.setContextMenu = function (menu) {
        Reflect.set(globalThis, 'testTrayMenu', menu)

        return set.call(this, menu)
      }
    })

    const pill = await windowByTitle(app, 'OpenYap Pill')

    await pill.getByRole('button', { name: 'Start recording', exact: true }).click()

    await expect
      .poll(() =>
        app.evaluate(({ Menu }) => {
          const menu = Reflect.get(globalThis, 'testTrayMenu')

          return menu instanceof Menu
            ? menu.items.map((item) => ({ id: item.id, label: item.label, enabled: item.enabled }))
            : []
        }),
      )
      .toContainEqual({ id: 'status', label: 'Recording…', enabled: false })

    await expect
      .poll(() =>
        app.evaluate(({ Menu }) => {
          const menu = Reflect.get(globalThis, 'testTrayMenu')

          return menu instanceof Menu ? menu.getMenuItemById('toggle')?.label : null
        }),
      )
      .toBe('Stop Dictation')

    await pill.getByRole('button', { name: 'Cancel recording', exact: true }).click()
    await expect(pill.locator('.capsule')).toHaveAttribute('data-presentation', 'idle')
    await clickTray(app, 'history')
    await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible()

    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find((window) => window.getTitle() === 'OpenYap')
        ?.close()
    })

    await clickTray(app, 'settings')
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()

    await expect
      .poll(() =>
        app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()
            .find((window) => window.getTitle() === 'OpenYap')
            ?.isVisible(),
        ),
      )
      .toBe(true)

    await clickTray(app, 'toggle')
    await expect(pill.locator('.capsule')).toHaveAttribute('data-presentation', 'recording')
    await pill.getByRole('button', { name: 'Cancel recording', exact: true }).click()

    await page
      .locator('[aria-label="Transcription"]')
      .getByRole('button', { name: 'Clear', exact: true })
      .click()

    await expect(page.locator('[aria-label="Transcription"]').getByRole('status')).toHaveText(
      'Cleared',
    )

    await clickTray(app, 'history')
    await clickTray(app, 'toggle')
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
    await expect(pill.locator('.capsule')).toHaveAttribute('data-presentation', 'idle')
  } finally {
    await cleanup(app, userData)
    await server.close()
  }
})
