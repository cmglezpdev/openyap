import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import { providerServer } from '@main/providers/test-server'
import { captureEvidence } from './evidence'
import {
  audioAudible,
  audioStarted,
  cleanup,
  launch,
  temporaryUserData,
  windowByTitle,
} from './helpers'
import { configureCompatible, restoreClipboard, saveClipboard } from './provider-helpers'

async function scenario(options: Parameters<typeof providerServer>[1] = {}, configure = true) {
  const userData = await temporaryUserData()
  const server = await providerServer('openai-compatible', options)
  const app = await launch(userData)
  const clipboard = await saveClipboard(app)
  const page = await windowByTitle(app, 'OpenYap')
  const pill = await windowByTitle(app, 'OpenYap Pill')

  if (configure) await configureCompatible(page, server.url, 'p10-fixture-key-5678')

  return {
    app,
    page,
    pill,
    async close() {
      try {
        await restoreClipboard(app, clipboard)
      } finally {
        await cleanup(app, userData)
        await server.close()
      }
    },
  }
}

const pillBounds = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((window) => window.getTitle() === 'OpenYap Pill')
      ?.getBounds(),
  )

// The size transition and the deferred window shrink have both finished.
const settled = (pill: Page) => pill.waitForTimeout(900)

test('every pill state draws in black and gray with the capsule fully inside its window', async () => {
  test.setTimeout(90_000)

  const h = await scenario({ delay: 4500 })

  try {
    const { app, pill } = h
    const evidence = { animations: 'disabled' as const }

    await settled(pill)
    await captureEvidence(pill, 'p10-pill-idle.png', evidence)

    await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
    await audioStarted(pill)
    await audioAudible(pill)
    await settled(pill)
    await captureEvidence(pill, 'p10-pill-recording.png', evidence)

    await pill.getByRole('button', { name: 'Confirm recording' }).click()
    await expect(pill.locator('.status-label')).toHaveText('Transcribing…')
    await settled(pill)
    await captureEvidence(pill, 'p10-pill-transcribing.png', evidence)

    await expect(pill.locator('.status-label')).toHaveText('Cleaning up…', { timeout: 10_000 })
    await settled(pill)
    await captureEvidence(pill, 'p10-pill-cleaning.png', evidence)

    const bounds = await pillBounds(app)
    const box = await pill.locator('.capsule').boundingBox()

    if (!bounds || !box) throw new Error('Pill bounds missing')

    expect(box.x).toBeGreaterThanOrEqual(12)
    expect(box.x + box.width).toBeLessThanOrEqual(bounds.width - 12)
    expect(box.y).toBeGreaterThanOrEqual(12)
    expect(box.y + box.height).toBeLessThanOrEqual(bounds.height - 12)

    // The paste state lasts about 100 ms in the real app, so main sends it to the view while the
    // window already has the processing size.
    await app.evaluate(({ BrowserWindow }, id) => {
      BrowserWindow.getAllWindows()
        .find((window) => window.getTitle() === 'OpenYap Pill')
        ?.webContents.send('openyap:sessions', [
          {
            id,
            seq: 99,
            startedAt: 0,
            state: 'ready',
            audioPath: 'a.webm',
            rawText: 'raw',
            finalText: 'final',
            cleanupError: null,
          },
        ])
    }, randomUUID())

    await expect(pill.locator('.status-label')).toHaveText('Pasting…')
    await settled(pill)
    await captureEvidence(pill, 'p10-pill-pasting.png', evidence)
  } finally {
    await h.close()
  }
})

const running = (pill: Page) =>
  pill.evaluate(() =>
    document
      .getAnimations()
      .filter((animation) => animation.playState === 'running')
      .map((animation) =>
        animation instanceof CSSAnimation ? animation.animationName : animation.constructor.name,
      ),
  )

test('an idle pill runs no animation until the pointer is over it, and reduced motion removes the ripple', async () => {
  const h = await scenario()

  try {
    const { pill } = h
    const capsule = pill.locator('.capsule')

    await settled(pill)
    expect(await running(pill)).toEqual([])

    await capsule.hover()
    await expect.poll(() => running(pill)).toContain('ripple')
    await expect(capsule).toHaveCSS('transform', /matrix\(1\.07/)

    await pill.mouse.move(0, 0)
    await expect.poll(() => running(pill)).toEqual([])

    await pill.emulateMedia({ reducedMotion: 'reduce' })
    await capsule.hover()
    await pill.waitForTimeout(300)
    expect(await running(pill)).toEqual([])
  } finally {
    await h.close()
  }
})

test('the audio bars follow the level with transform only and never change their height', async () => {
  const h = await scenario()

  try {
    const { pill } = h

    await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
    await audioStarted(pill)
    await audioAudible(pill)
    await pill.waitForTimeout(700)

    const samples = await pill.evaluate(async () => {
      const bars = [...document.querySelectorAll('.audio-bar')]
      const out: { height: string; transform: string }[][] = []

      for (let frame = 0; frame < 30; frame++) {
        out.push(
          bars.map((bar) => {
            const style = getComputedStyle(bar)

            return { height: style.height, transform: style.transform }
          }),
        )

        await new Promise((resolve) => requestAnimationFrame(resolve))
      }

      return out
    })

    expect(samples.flat().every((sample) => sample.height === '18px')).toBe(true)
    expect(new Set(samples.flat().map((sample) => sample.transform)).size).toBeGreaterThan(1)

    await pill.getByRole('button', { name: 'Cancel recording' }).click()
  } finally {
    await h.close()
  }
})
