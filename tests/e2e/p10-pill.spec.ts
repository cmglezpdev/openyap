import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import { providerServer } from '@main/providers/test-server'
import { captureEvidence } from './evidence'
import { processingLabels } from '@shared/pill'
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
// The window has stopped changing size, which includes a deferred shrink.
async function stableBounds(app: ElectronApplication) {
  let last = await pillBounds(app)

  for (let attempt = 0; attempt < 20; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 700))

    const next = await pillBounds(app)

    if (JSON.stringify(next) === JSON.stringify(last)) return next

    last = next
  }

  throw new Error('The pill window never settled')
}

const settled = (pill: Page) => pill.waitForTimeout(900)

// Outside the viewport, so the pointer leaves the pill surface as well as the capsule.
const leave = (pill: Page) => pill.mouse.move(-20, -20)

async function expectProcessingLayout(pill: Page, status: { label: string; width: number }) {
  const layout = await pill.locator('.capsule').evaluate((capsule) => {
    const label = capsule.querySelector('.status-label')
    const dots = capsule.querySelector('.working')

    if (!label || !dots) throw new Error('Processing content missing')

    const box = capsule.getBoundingClientRect()
    const text = label.getBoundingClientRect()
    const work = dots.getBoundingClientRect()
    const marker = document.createElement('span')

    marker.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline'
    label.append(marker)

    const baselineOffset = work.bottom - marker.getBoundingClientRect().bottom

    marker.remove()

    return {
      baselineOffset,
      width: box.width,
      height: box.height,
      left: text.left - box.left,
      right: box.right - work.right,
      gap: work.left - text.right,
    }
  })

  expect(layout.width).toBeCloseTo(status.width, 1)
  expect(layout.height).toBe(34)
  expect(layout.left).toBeCloseTo(14, 1)
  expect(layout.right).toBeCloseTo(14, 1)
  expect(layout.gap).toBe(2.5)
  expect(layout.baselineOffset).toBe(0)
  await expect(pill.getByRole('status')).toHaveAccessibleName(status.label)
}

test('every pill state draws in black and gray with the capsule fully inside its window', async () => {
  test.setTimeout(90_000)

  const h = await scenario({ delay: 4500 })

  try {
    const { app, pill } = h
    const evidence = { animations: 'disabled' as const }

    await settled(pill)
    await expect(pill.locator('.capsule')).toHaveCSS('width', '104px')
    await expect(pill.locator('.capsule')).toHaveCSS('height', '30px')
    await captureEvidence(pill, 'p10-pill-idle.png', evidence)

    await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
    await audioStarted(pill)
    await audioAudible(pill)
    await settled(pill)
    await expect(pill.locator('.capsule')).toHaveCSS('width', '128px')
    await expect(pill.locator('.capsule')).toHaveCSS('height', '36px')
    await captureEvidence(pill, 'p10-pill-recording.png', evidence)

    await pill.getByRole('button', { name: 'Confirm recording' }).click()
    await expect(pill.locator('.status-label')).toHaveText('Transcribing')
    await settled(pill)
    await expectProcessingLayout(pill, processingLabels.transcribing)
    await captureEvidence(pill, 'p10-pill-transcribing.png', evidence)

    await expect(pill.locator('.status-label')).toHaveText('Cleaning up', { timeout: 10_000 })
    await settled(pill)
    await expectProcessingLayout(pill, processingLabels.cleaning)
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

    await expect(pill.locator('.status-label')).toHaveText('Pasting')
    await settled(pill)
    await expectProcessingLayout(pill, processingLabels.pasting)
    await captureEvidence(pill, 'p10-pill-pasting.png', evidence)

    await pill.emulateMedia({ reducedMotion: 'reduce' })
    expect(await running(pill)).toEqual([])
    await expect(pill.getByRole('status')).toHaveAccessibleName('Pasting')

    expect(
      await pill
        .locator('.status-letter')
        .evaluateAll((letters) =>
          letters.every((letter) => getComputedStyle(letter).opacity === '1'),
        ),
    ).toBe(true)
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

    await leave(pill)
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

test('the disabled pill and the setup notice use the same black and gray', async () => {
  const h = await scenario({}, false)

  try {
    const { pill } = h
    const evidence = { animations: 'disabled' as const }

    await settled(pill)
    await captureEvidence(pill, 'p10-pill-disabled.png', evidence)
    await pill.locator('.capsule').hover()

    await expect(pill.getByRole('status')).toHaveText(
      'Set up a transcription API key in Settings first.',
    )

    await settled(pill)
    await captureEvidence(pill, 'p10-pill-setup-notice.png', evidence)
  } finally {
    await h.close()
  }
})

const reason = (length: number) =>
  Array.from({ length }, (_, index) => `word${index + 1}`)
    .join(' ')
    .slice(0, length)

// A capture failure carries the message as written, where a provider error is cut at 200 characters.
async function failedRecording(h: Awaited<ReturnType<typeof scenario>>, message: string) {
  const { pill } = h

  await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
  await audioStarted(pill)

  const id = await pill.locator('[data-session-id]').getAttribute('data-session-id')

  await pill.evaluate(
    ({ id, error }) => {
      window.openyap.captureFailed({ id: id as never, error })
    },
    { id, error: message },
  )

  await expect(pill.getByRole('alert')).toBeVisible()
  await leave(pill)
  await settled(pill)
}

// Records the notice, the capsule and the viewport on every frame until stopped.
const watchFrames = (pill: Page) =>
  pill.evaluate(() => {
    const frames: {
      noticeTop: number
      noticeBottom: number
      capsuleBottom: number
      viewport: number
      expanded: string | null
      cut: boolean
    }[] = []

    let stop = false

    function sample(): void {
      const notice = document.querySelector('.pill-notice')
      const text = notice?.querySelector('p')
      const capsule = document.querySelector('.capsule')?.getBoundingClientRect()

      if (notice && text && capsule) {
        const box = notice.getBoundingClientRect()

        frames.push({
          noticeTop: box.top,
          noticeBottom: box.bottom,
          capsuleBottom: capsule.bottom,
          viewport: window.innerHeight,
          expanded: notice.getAttribute('data-expanded'),
          cut:
            notice.getAttribute('data-expanded') === 'true' &&
            text.scrollHeight > text.clientHeight,
        })
      }

      if (!stop) requestAnimationFrame(sample)
    }

    requestAnimationFrame(sample)

    Object.assign(window, {
      stopFrames: () => {
        stop = true

        return frames
      },
    })
  })

const stopFrames = (pill: Page) =>
  pill.evaluate(() =>
    (
      window as unknown as {
        stopFrames(): {
          noticeTop: number
          noticeBottom: number
          capsuleBottom: number
          viewport: number
          expanded: string | null
          cut: boolean
        }[]
      }
    ).stopFrames(),
  )

test('a long error shows one line with a more hint, expands while hovered, and no frame is clipped', async () => {
  test.setTimeout(60_000)

  const h = await scenario()

  try {
    const { app, pill } = h
    const evidence = { animations: 'disabled' as const }
    const notice = pill.locator('.pill-notice')
    const text = notice.locator('p')

    await failedRecording(h, reason(240))
    await expect(notice).toHaveAttribute('data-expanded', 'false')
    await expect(notice.locator('.notice-more')).toBeVisible()
    expect(await text.evaluate((p) => p.getBoundingClientRect().height)).toBe(16)
    expect(await text.evaluate((p) => p.scrollWidth > p.clientWidth)).toBe(true)

    const collapsed = await stableBounds(app)

    await captureEvidence(pill, 'p10-pill-error-collapsed.png', evidence)

    await watchFrames(pill)
    await pill.locator('.capsule').hover()
    await expect(notice).toHaveAttribute('data-expanded', 'true')
    await expect(notice.locator('.notice-more')).toHaveCount(0)
    await settled(pill)
    await captureEvidence(pill, 'p10-pill-error-expanded.png', evidence)

    const expanded = await pillBounds(app)

    expect(expanded?.height).toBeGreaterThan(collapsed?.height ?? 0)

    // The window grows upward and the capsule stays where it was.
    expect((expanded?.y ?? 0) + (expanded?.height ?? 0)).toBe(
      (collapsed?.y ?? 0) + (collapsed?.height ?? 0),
    )

    await leave(pill)
    await expect(notice).toHaveAttribute('data-expanded', 'false')

    await expect
      .poll(() => pillBounds(app).then((bounds) => bounds?.height))
      .toBe(collapsed?.height)

    const frames = await stopFrames(pill)

    expect(frames.some((frame) => frame.expanded === 'true')).toBe(true)

    for (const frame of frames) {
      expect(frame.noticeTop).toBeGreaterThanOrEqual(0)
      expect(frame.noticeBottom).toBeLessThanOrEqual(frame.viewport)
      expect(frame.capsuleBottom).toBeLessThanOrEqual(frame.viewport)
      expect(frame.cut).toBe(false)
    }

    console.log(
      `Expand and collapse: ${frames.length} frames sampled, window ${collapsed?.height} px collapsed and ${expanded?.height} px expanded, no frame clipped`,
    )
  } finally {
    await h.close()
  }
})

test('an error past ten lines scrolls inside its box and the box stays in the window', async () => {
  const h = await scenario()

  try {
    const { pill } = h
    const notice = pill.locator('.pill-notice')
    const text = notice.locator('p')

    await failedRecording(h, reason(900))
    await pill.locator('.capsule').hover()
    await expect(notice).toHaveAttribute('data-expanded', 'true')
    await settled(pill)

    const box = await text.evaluate((p) => ({
      client: p.clientHeight,
      scroll: p.scrollHeight,
      bottom: p.getBoundingClientRect().bottom,
      top: p.getBoundingClientRect().top,
      viewport: window.innerHeight,
    }))

    expect(box.client).toBeLessThanOrEqual(160)
    expect(box.scroll).toBeGreaterThan(box.client)
    expect(box.top).toBeGreaterThanOrEqual(0)
    expect(box.bottom).toBeLessThanOrEqual(box.viewport)

    await text.hover()
    await pill.mouse.wheel(0, 200)
    await expect.poll(() => text.evaluate((p) => p.scrollTop)).toBeGreaterThan(0)
  } finally {
    await h.close()
  }
})
