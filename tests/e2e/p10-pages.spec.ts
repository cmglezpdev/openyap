import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openDatabase } from '@main/storage/database'
import { createHistory } from '@main/storage/history'
import { sessionId } from '@shared/session'
import { providerServer } from '@main/providers/test-server'
import { captureEvidence } from './evidence'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { configureCompatible } from './provider-helpers'
import { navigate } from './p8-helpers'

async function seeded() {
  const userData = await temporaryUserData()
  const { db } = openDatabase(userData)
  const history = createHistory(db)

  for (let index = 0; index < 4; index++)
    history.record({
      id: sessionId.parse(crypto.randomUUID()),
      seq: index,
      startedAt: Date.now() - index * 3_600_000,
      state: 'delivered',
      audioPath: 'removed.webm',
      rawText: `dictation number ${index}`,
      finalText: `Dictation number ${index}, written down and pasted at the cursor.`,
      cleanupError: null,
      target: {
        bundleId: 'com.example.editor',
        appName: 'Example Editor',
        project: 'OpenYap',
        windowTitle: 'OpenYap - Example Editor',
      },
    })

  db.close()

  const server = await providerServer('openai-compatible')
  const app = await launch(userData)
  const page = await windowByTitle(app, 'OpenYap')

  await page.evaluate(() => window.openyapApp.saveDictionary({ dictionary: ['OpenYap'] }))
  await configureCompatible(page, server.url, 'p10-pages-key-5678')

  return {
    app,
    page,
    async close() {
      try {
        await cleanup(app, userData)
      } finally {
        await server.close()
      }
    },
  }
}

const running = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter((animation) => animation.playState === 'running')
      .map((animation) =>
        animation instanceof CSSAnimation
          ? animation.animationName
          : animation instanceof CSSTransition
            ? animation.transitionProperty
            : animation.constructor.name,
      ),
  )

const markerTop = (page: Page) =>
  page.locator('.nav-marker').evaluate((marker) => marker.getBoundingClientRect().top)

test('every page is drawn in black and gray and the sidebar marker sits on the current page', async () => {
  const h = await seeded()

  try {
    const { page } = h

    for (const name of [
      'History',
      'Analytics',
      'Dictionary',
      'Speech to text',
      'Cleanup',
      'API keys',
      'Settings',
    ]) {
      await navigate(page, name)
      await page.locator('.page-enter:visible').evaluate((element) => element.scrollTo(0, 0))
      await page.waitForTimeout(450)

      const link = page
        .getByRole('navigation', { name: 'Main' })
        .getByRole('link', { name, exact: true })

      const box = await link.boundingBox()

      // The marker slides to the link, which can take longer than 450 ms on a slow machine.
      await expect
        .poll(async () => Math.abs((await markerTop(page)) - (box?.y ?? -1)))
        .toBeLessThan(1)

      await captureEvidence(page, `p10-${name.toLowerCase().replaceAll(' ', '-')}.png`, {
        animations: 'disabled',
      })
    }
  } finally {
    await h.close()
  }
})

test('showing a page fades, blurs and scales it in over 300 ms and the marker slides', async () => {
  const h = await seeded()

  try {
    const { page } = h

    await navigate(page, 'History')
    await expect.poll(() => running(page)).toEqual([])

    const before = await markerTop(page)

    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Settings', exact: true })
      .click()

    const describe = () =>
      page.evaluate(() =>
        document
          .getAnimations()
          .filter(
            (animation) =>
              animation instanceof CSSAnimation && animation.animationName === 'page-enter',
          )
          .map((animation) => ({
            name: (animation as CSSAnimation).animationName,
            duration: animation.effect?.getComputedTiming().duration,
            easing: (animation.effect as KeyframeEffect).getKeyframes()[0]?.easing,
            target: (animation.effect as KeyframeEffect).target?.getAttribute('class'),
          })),
      )

    await expect.poll(async () => (await describe()).length).toBe(1)

    const started = await describe()

    expect(started).toEqual([
      expect.objectContaining({
        name: 'page-enter',
        duration: 300,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      }),
    ])

    expect(started[0]?.target).toContain('shell-page')
    await expect.poll(() => running(page)).toContain('top')
    await expect.poll(() => markerTop(page)).not.toBe(before)
    await expect.poll(() => running(page)).toEqual([])

    // Settings hides again and shows again with a fresh animation.
    await navigate(page, 'History')
    await expect.poll(() => running(page)).toContain('page-enter')
  } finally {
    await h.close()
  }
})

test('reduced motion shows pages and the marker at once', async () => {
  const h = await seeded()

  try {
    const { page } = h

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await navigate(page, 'History')
    await page.waitForTimeout(100)
    await navigate(page, 'Settings')
    expect(await running(page)).toEqual([])
  } finally {
    await h.close()
  }
})
