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
