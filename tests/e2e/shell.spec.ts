import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { providerServer } from '@main/providers/test-server'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { configureCompatible } from './provider-helpers'
import { navigate } from './p8-helpers'

// Electron adds each drag rectangle and subtracts each no-drag rectangle in document order, so a
// later drag area takes the clicks of an earlier button. Playwright clicks skip drag areas.
test('no drag area covers a control, with the sidebar pinned and hidden', async () => {
  const userData = await temporaryUserData()
  const server = await providerServer('openai-compatible')
  const app = await launch(userData)

  const covered = (page: Page) =>
    page.evaluate(() => {
      const region = (element: Element) =>
        getComputedStyle(element).getPropertyValue('-webkit-app-region')

      const all = [...document.querySelectorAll('body *')]

      return all
        .filter((element) => element.matches('button, a') && element.checkVisibility())
        .filter((element) => {
          const { x, y, width, height } = element.getBoundingClientRect()
          const point = { x: x + width / 2, y: y + height / 2 }
          let drag = false

          for (const other of all) {
            const box = other.getBoundingClientRect()

            if (
              point.x < box.left ||
              point.x > box.right ||
              point.y < box.top ||
              point.y > box.bottom
            )
              continue

            if (region(other) === 'drag') drag = true
            if (region(other) === 'no-drag') drag = false
          }

          return drag
        })
        .map((element) => element.getAttribute('aria-label') ?? element.textContent)
    })

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await configureCompatible(page, server.url, 'drag-fixture-1234')
    await navigate(page, 'History')
    expect(await covered(page)).toEqual([])

    const toggle = page.getByRole('button', { name: 'Sidebar', exact: true })

    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')

    await page
      .locator('.shell-card')
      .evaluate((card) =>
        Promise.all(card.getAnimations({ subtree: true }).map((animation) => animation.finished)),
      )

    expect(await covered(page)).toEqual([])

    const sidebar = page.locator('[data-slot="sidebar-container"]')

    await expect(sidebar).toHaveCSS('opacity', '0')
    await page.getByTestId('sidebar-edge').hover()
    await expect(sidebar).toHaveCSS('opacity', '1')
    await expect(sidebar).toHaveCSS('pointer-events', 'auto')
    await page.mouse.move(600, 400)
    await expect(sidebar).toHaveCSS('opacity', '0')
  } finally {
    await cleanup(app, userData)
    await server.close()
  }
})

test('the sidebar groups every page, keeps Settings at the bottom and fits the smallest window', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'History')

    const nav = page.getByRole('navigation', { name: 'Main' })

    const names = async (group: string) =>
      (await nav.getByRole('group', { name: group }).getByRole('link').allTextContents()).map(
        (name) => name.trim(),
      )

    await expect(page.getByRole('heading', { name: 'History', level: 1 })).toBeVisible()
    expect(await names('Workspace')).toEqual(['History', 'Analytics', 'Dictionary'])
    expect(await names('Models')).toEqual(['Speech to text', 'Cleanup', 'API keys'])

    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find((window) => window.getTitle() === 'OpenYap')
        ?.setSize(780, 540)
    })

    await expect.poll(() => page.evaluate(() => innerHeight)).toBe(540)

    const boxes = await Promise.all(
      (await nav.getByRole('link').all()).map((link) => link.boundingBox()),
    )

    expect(boxes).toHaveLength(7)

    for (const [index, box] of boxes.entries()) {
      const previous = boxes[index - 1]

      expect(box?.y).toBeGreaterThanOrEqual(previous ? previous.y + previous.height : 64)
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(540)
    }

    await navigate(page, 'History')
    await page.keyboard.press('ControlOrMeta+Comma')
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()

    await expect(nav.getByRole('link', { name: 'Settings' })).toHaveAttribute(
      'aria-current',
      'page',
    )

    expect(await page.evaluate(() => document.querySelectorAll('[aria-current=page]').length)).toBe(
      1,
    )
  } finally {
    await cleanup(app, userData)
  }
})

test('a popup closes when another page opens', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'API keys')
    await page.getByRole('button', { name: 'Actions for E2E key', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Delete', exact: true }).click()
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await navigate(page, 'Speech to text')
    await page.getByRole('button', { name: 'Add a key to start' }).click()

    const popup = page.getByRole('dialog', { name: 'New API key' })

    await expect(popup).toBeVisible()

    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find((window) => window.getTitle() === 'OpenYap')
        ?.webContents.send('openyap:app:navigate', 'settings')
    })

    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
    await expect(popup).toHaveCount(0)
  } finally {
    await cleanup(app, userData)
  }
})
