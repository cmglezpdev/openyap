import { expect, test } from '@playwright/test'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { navigate } from './p8-helpers'
import { openWorkspace } from './provider-helpers'
import { fakeUpdater, publishUpdate, release, updateCalls } from './update-helpers'

test('development hides the updater and shows the version and disabled check in About', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Settings')

    const about = page.getByRole('region', { name: 'About' })

    await expect(
      about.getByText(`OpenYap ${await app.evaluate(({ app }) => app.getVersion())}`, {
        exact: true,
      }),
    ).toBeVisible()

    await expect(about.getByText('Updates are off in development builds.')).toBeVisible()
    await expect(about.getByRole('button', { name: 'Check for updates' })).toBeDisabled()

    await expect(
      page.locator('[data-slot="sidebar-footer"] button[aria-label="Check for updates"]'),
    ).toHaveCount(0)
  } finally {
    await cleanup(app, userData)
  }
})

test('manual checks spin, confirm no update briefly, and share state with About', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await openWorkspace(page)

    await fakeUpdater(app, { kind: 'idle', checkedAt: Date.now() - 240_000 })
    await page.reload()
    await navigate(page, 'Settings')

    const sidebar = page.locator('[data-slot="sidebar-footer"]')
    const check = sidebar.getByRole('button', { name: 'Check for updates', exact: true })

    await check.hover()

    await expect(page.locator('[data-slot="tooltip-content"]')).toHaveText(
      'Check for updates · Checked 4 min ago',
    )

    await page.clock.install()
    await check.click()

    const checking = sidebar.getByRole('button', { name: 'Checking for updates' })

    await expect(checking).toHaveAttribute('aria-disabled', 'true')
    await expect(checking.locator('svg')).toHaveClass(/animate-spin/)
    await expect(page.getByRole('region', { name: 'About' }).getByRole('button')).toBeDisabled()
    await checking.click({ force: true })
    expect((await updateCalls(app)).filter((call) => call === 'checkForUpdate')).toHaveLength(1)
    await publishUpdate(app, { kind: 'idle', checkedAt: Date.now() })
    await check.hover()

    await expect(page.locator('[data-slot="tooltip-content"]')).toHaveText(
      'OpenYap is up to date · 0.1.0',
    )

    await page.clock.fastForward(5100)
    await page.mouse.move(500, 200)
    await check.hover()

    await expect(page.locator('[data-slot="tooltip-content"]')).toHaveText(
      'Check for updates · Checked just now',
    )

    expect((await updateCalls(app)).filter((call) => call === 'getUpdate')).toHaveLength(1)
    await page.getByRole('region', { name: 'About' }).getByRole('button').click()
    await expect(checking).toBeVisible()
  } finally {
    await cleanup(app, userData)
  }
})

test('hover changelog stays reachable to install, then shows progress, both waits, and restart', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await openWorkspace(page)

    await fakeUpdater(app, { kind: 'available', release })
    await page.reload()

    const update = page.getByRole('button', { name: 'OpenYap updates', exact: true })

    await update.hover()

    const popup = page.getByRole('dialog')

    await expect(popup.getByText('OpenYap 0.1.1 is available')).toBeVisible()
    await expect(popup.getByText('You have 0.1.0')).toBeVisible()
    await expect(popup.getByRole('heading', { name: 'Features' })).toBeVisible()
    await expect(popup.getByText('Check for updates from the sidebar')).toBeVisible()
    await expect(update.locator('[data-slot="update-dot"]')).toHaveAttribute('data-kind', 'update')

    const buttonBounds = await update.boundingBox()
    const popupBounds = await popup.boundingBox()

    expect(popupBounds!.x).toBeGreaterThan(buttonBounds!.x + buttonBounds!.width)

    expect(
      Math.abs(popupBounds!.y + popupBounds!.height - buttonBounds!.y - buttonBounds!.height),
    ).toBeLessThan(2)

    const install = popup.getByRole('button', { name: 'Update and restart' })

    await install.hover()
    await install.click()
    await expect(popup.getByText('Downloading')).toBeVisible()
    await expect(install).toBeDisabled()
    expect(await updateCalls(app)).toContain('installUpdate')

    await publishUpdate(app, {
      kind: 'downloading',
      release,
      received: 42_000_000,
      total: 115_000_000,
    })

    await expect(popup.getByText('42 of 115 MB')).toBeVisible()
    await expect(popup.getByRole('progressbar')).toHaveAttribute('aria-valuenow', /36\.5/)
    await publishUpdate(app, { kind: 'waiting', release, stage: 'download' })

    await expect(
      popup.getByText('OpenYap downloads the update when your dictation finishes.'),
    ).toBeVisible()

    await publishUpdate(app, { kind: 'waiting', release, stage: 'install' })
    await expect(popup.getByText('OpenYap restarts when your dictation finishes.')).toBeVisible()
    await publishUpdate(app, { kind: 'installing', release })
    await expect(popup.getByText('Restarting OpenYap…')).toBeVisible()
    await expect(popup.getByRole('button')).toHaveCount(0)
    await expect(update.locator('svg')).toHaveClass(/animate-spin/)
    await page.emulateMedia({ reducedMotion: 'reduce' })

    expect(
      await update.locator('svg').evaluate((icon) => getComputedStyle(icon).animationName),
    ).toBe('none')
  } finally {
    await cleanup(app, userData)
  }
})

test('errors retry the failed step and a sidebar click checks again', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await openWorkspace(page)

    await fakeUpdater(app, {
      kind: 'error',
      retry: 'check',
      message: 'Could not reach github.com.',
    })

    await page.reload()

    const update = page.getByRole('button', { name: 'OpenYap updates', exact: true })

    await update.hover()

    const popup = page.getByRole('dialog')

    await expect(popup.getByText('Could not reach github.com.')).toBeVisible()
    await expect(update.locator('[data-slot="update-dot"]')).toHaveAttribute('data-kind', 'error')
    await popup.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByRole('button', { name: 'Checking for updates' })).toBeVisible()

    await publishUpdate(app, {
      kind: 'error',
      retry: 'download',
      release,
      message: 'The connection to github.com was lost.',
    })

    await update.hover()
    await expect(popup.getByText('The connection to github.com was lost.')).toBeVisible()
    await popup.getByRole('button', { name: 'Try again' }).click()
    await expect(popup.getByText('Downloading')).toBeVisible()

    expect((await updateCalls(app)).filter((call) => call !== 'getUpdate')).toEqual([
      'checkForUpdate',
      'installUpdate',
    ])

    await publishUpdate(app, { kind: 'available', release })
    await update.click()
    await expect(page.getByRole('button', { name: 'Checking for updates' })).toBeVisible()
  } finally {
    await cleanup(app, userData)
  }
})

test('a keyboard and pointer can reach the changelog while the sidebar is peeking', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await openWorkspace(page)

    await fakeUpdater(app, {
      kind: 'available',
      release: {
        ...release,
        notes: [
          {
            title: 'Features',
            items: Array.from({ length: 30 }, (_, i) => `Release item ${i + 1}`),
          },
        ],
      },
    })

    await page.reload()
    await page.getByRole('button', { name: 'Sidebar', exact: true }).click()
    await page.getByTestId('sidebar-edge').hover()
    await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute('data-peek', 'true')

    const update = page.getByRole('button', { name: 'OpenYap updates', exact: true })

    await update.hover()

    const popup = page.getByRole('dialog')

    await expect(popup).toBeVisible()
    await popup.getByRole('button', { name: 'Update and restart' }).hover()
    await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute('data-peek', 'true')

    const notes = popup.getByLabel('Release notes')

    expect(await notes.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(
      true,
    )

    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Sidebar', exact: true }).click()
    await update.focus()
    await expect(popup).toBeVisible()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(popup.getByRole('button', { name: 'Update and restart' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(popup).toBeHidden()

    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )

    await expect(popup).toBeHidden()
    await update.focus()
    await expect(popup).toBeVisible()
  } finally {
    await cleanup(app, userData)
  }
})
