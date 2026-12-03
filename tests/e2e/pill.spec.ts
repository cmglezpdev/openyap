import { captureEvidence } from './evidence'
import { readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { configuredCapture } from './configured-capture'
import {
  audioAudible,
  audioStarted,
  launch,
  observe,
  temporaryUserData,
  windowByTitle,
} from './helpers'

test('start and confirm save exactly one microphone recording larger than 1 kB', async () => {
  const userData = await temporaryUserData()
  const fixture = await configuredCapture(userData, true, true, 1000)
  const app = fixture.app

  try {
    const pill = await windowByTitle(app, 'OpenYap Pill')

    console.log(
      `Fake microphone capture, macOS permission status: ${await app.evaluate(({ systemPreferences }) => systemPreferences.getMediaAccessStatus('microphone'))}`,
    )

    await captureEvidence(pill, 'p3-pill-idle.png')
    await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
    await expect(pill.locator('[data-state="recording"]')).toHaveCount(1)
    await audioStarted(pill)
    await audioAudible(pill)
    await pill.waitForTimeout(700)

    await expect
      .poll(() =>
        pill
          .locator('.audio-bar')
          .evaluateAll((bars) =>
            Math.max(...bars.map((bar) => bar.getBoundingClientRect().height)),
          ),
      )
      .toBeGreaterThan(7)

    await captureEvidence(pill, 'p3-pill-recording.png')
    await pill.getByRole('button', { name: 'Confirm recording' }).click()
    await expect(pill.locator('[data-state="recording"]')).toHaveCount(0)
    await pill.waitForTimeout(250)
    await captureEvidence(pill, 'p3-pill-processing.png')

    const directory = join(userData, 'recordings')
    const files = await readdir(directory)

    expect(files).toHaveLength(1)
    expect(files[0]).toMatch(/^[a-f0-9-]+\.webm$/)

    const file = join(directory, files[0] ?? '')
    const bytes = (await stat(file)).size

    expect(bytes).toBeGreaterThan(1024)
    console.log(`Saved audio files: ${files.length}; bytes: ${bytes}; WebM header verified below`)
    expect((await readFile(file)).subarray(0, 4)).toEqual(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
    await expect(pill.locator('.audio-bar')).toHaveCount(0)
  } finally {
    await fixture.close(app)
  }
})

test('a second recording starts under 1 s after stop and both ready states reach the pill', async () => {
  const userData = await temporaryUserData()
  const fixture = await configuredCapture(userData, true, true, 1000)
  const app = fixture.app

  try {
    const pill = await windowByTitle(app, 'OpenYap Pill')

    await observe(pill)

    const start = pill.getByRole('button', { name: 'Start recording', exact: true })
    const confirm = pill.getByRole('button', { name: 'Confirm recording' })

    await start.click()
    await audioStarted(pill)
    await audioAudible(pill)
    await pill.waitForTimeout(350)
    await confirm.click()
    await expect(pill.locator('[data-state="transcribing"]')).toHaveCount(1)
    await start.click()
    await expect(pill.locator('[data-state="recording"]')).toHaveCount(1)
    await expect(pill.locator('[data-session-id]')).toHaveCount(2)

    const gap = await pill.evaluate(() => {
      const values = Reflect.get(window, 'observations') as {
        id: string
        state: string
        at: number
      }[]

      const first = values.find((item) => item.state === 'recording')
      const second = values.find((item) => item.state === 'recording' && item.id !== first?.id)
      const clicks = Reflect.get(window, 'clicks') as number[]

      if (!second || clicks[1] === undefined) throw new Error('Missing stop or second start')

      return second.at - clicks[1]
    })

    expect(gap).toBeLessThan(1000)

    await expect
      .poll(() =>
        pill.evaluate(
          () =>
            performance
              .getEntriesByType('mark')
              .filter((entry) => entry.name.startsWith('openyap:media-start:')).length,
        ),
      )
      .toBe(2)

    await audioAudible(pill)
    await pill.waitForTimeout(350)
    await confirm.click()

    await expect
      .poll(
        () =>
          pill.evaluate(() => {
            const values = Reflect.get(window, 'observations') as { id: string; state: string }[]

            return new Set(values.filter((item) => item.state === 'ready').map((item) => item.id))
              .size
          }),
        { timeout: 15_000 },
      )
      .toBe(2)

    await expect(pill.locator('[data-session-id]')).toHaveCount(0, { timeout: 10_000 })
    console.log(`Second recording gap: ${gap.toFixed(2)} ms; ready sessions observed: 2`)
  } finally {
    await fixture.close(app)
  }
})

test('pointer drag persists the pill position across a restart', async () => {
  const userData = await temporaryUserData()
  const fixture = await configuredCapture(userData)
  let app = fixture.app

  try {
    const pill = await windowByTitle(app, 'OpenYap Pill')

    const before = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((window) => window.getTitle() === 'OpenYap Pill')
        ?.getBounds(),
    )

    if (!before) throw new Error('Pill missing')

    const box = await pill.getByRole('button').boundingBox()

    if (!box) throw new Error('Pill button missing')

    await pill.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await pill.mouse.down()
    await pill.mouse.move(box.x + box.width / 2 - 100, box.y + box.height / 2 - 80, { steps: 1 })
    await pill.mouse.up()

    await expect
      .poll(() =>
        app.evaluate(({ BrowserWindow }) => {
          const bounds = BrowserWindow.getAllWindows()
            .find((window) => window.getTitle() === 'OpenYap Pill')
            ?.getBounds()

          return bounds && { x: bounds.x, y: bounds.y }
        }),
      )
      .toEqual({ x: before.x - 100, y: before.y - 80 })

    const dragged = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((window) => window.getTitle() === 'OpenYap Pill')
        ?.getBounds(),
    )

    await expect(pill.locator('[data-session-id]')).toHaveCount(0)
    await app.close()

    expect(
      JSON.parse(await readFile(join(userData, 'settings.json'), 'utf8')).pillPosition,
    ).toEqual({ x: before.x - 100, y: before.y - 80 })

    app = await launch(userData)
    await windowByTitle(app, 'OpenYap Pill')

    expect(
      await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .find((window) => window.getTitle() === 'OpenYap Pill')
          ?.getBounds(),
      ),
    ).toEqual(dragged)
  } finally {
    await fixture.close(app)
  }
})

test('denied microphone permission cancels capture and displays the blocked state', async () => {
  const userData = await temporaryUserData()
  const fixture = await configuredCapture(userData, true, false)
  const app = fixture.app

  try {
    const pill = await windowByTitle(app, 'OpenYap Pill')

    await observe(pill)

    await app.evaluate(({ BrowserWindow }) => {
      const contents = BrowserWindow.getAllWindows().find(
        (window) => window.getTitle() === 'OpenYap Pill',
      )?.webContents

      contents?.session.setPermissionCheckHandler(() => false)

      contents?.session.setPermissionRequestHandler((_sender, _permission, callback) => {
        callback(false)
      })
    })

    await pill.getByRole('button').click()
    await expect(pill.getByText('Microphone blocked', { exact: true })).toBeVisible()

    await expect
      .poll(() =>
        pill.evaluate(() => {
          const values = Reflect.get(window, 'observations') as { state: string }[]

          return values.some((item) => item.state === 'cancelled')
        }),
      )
      .toBe(true)

    await expect(pill.locator('[data-session-id]')).toHaveCount(0)
  } finally {
    await fixture.close(app)
  }
})

test('permission handlers allow audio in both windows and deny the camera', async () => {
  const userData = await temporaryUserData()
  const fixture = await configuredCapture(userData, true, false)
  const app = fixture.app

  try {
    const pill = await windowByTitle(app, 'OpenYap Pill')
    const main = await windowByTitle(app, 'OpenYap')

    const request = (page: Page, constraints: MediaStreamConstraints) =>
      page.evaluate(async (wanted) => {
        try {
          const stream = await navigator.mediaDevices.getUserMedia(wanted)

          stream.getTracks().forEach((track) => {
            track.stop()
          })

          return 'granted'
        } catch (error) {
          return error instanceof DOMException ? error.name : 'unknown'
        }
      }, constraints)

    for (const page of [pill, main]) {
      expect(await request(page, { video: true })).toBe('NotAllowedError')
      expect(await request(page, { audio: true, video: true })).toBe('NotAllowedError')
      expect(await request(page, { audio: true })).toBe('granted')
    }

    await pill.getByRole('button').click()
    await audioStarted(pill)
    await audioAudible(pill)
    await pill.getByRole('button', { name: 'Confirm recording' }).click()
    await expect(pill.locator('[data-state="recording"]')).toHaveCount(0)
  } finally {
    await fixture.close(app)
  }
})

test('normal macOS capture requests the system microphone permission API', async () => {
  test.skip(process.platform !== 'darwin')

  const userData = await temporaryUserData()
  const fixture = await configuredCapture(userData, false, false)
  const app = fixture.app

  try {
    const pill = await windowByTitle(app, 'OpenYap Pill')

    console.log(
      `Native microphone status without fake flags: ${await app.evaluate(({ systemPreferences }) => systemPreferences.getMediaAccessStatus('microphone'))}`,
    )

    await app.evaluate(({ systemPreferences }) => {
      Object.assign(globalThis, { microphoneRequests: [] })

      systemPreferences.askForMediaAccess = async (mediaType) => {
        const requests = Reflect.get(globalThis, 'microphoneRequests') as string[]

        requests.push(mediaType)

        return false
      }
    })

    await pill.getByRole('button').click()
    await expect(pill.getByText('Microphone blocked', { exact: true })).toBeVisible()

    expect(await app.evaluate(() => Reflect.get(globalThis, 'microphoneRequests'))).toEqual([
      'microphone',
    ])
  } finally {
    await fixture.close(app)
  }
})

test('cancel discards the microphone capture without an audio file or transcription', async () => {
  const userData = await temporaryUserData()
  const fixture = await configuredCapture(userData)
  const app = fixture.app

  try {
    const pill = await windowByTitle(app, 'OpenYap Pill')

    await observe(pill)
    await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
    await audioStarted(pill)
    await audioAudible(pill)
    await pill.getByRole('button', { name: 'Cancel recording' }).click()
    await expect(pill.locator('[data-presentation="idle"]')).toHaveCount(1)
    await pill.waitForTimeout(250)

    const files = await readdir(join(userData, 'recordings')).catch((error) => {
      if (error.code === 'ENOENT') return []

      throw error
    })

    expect(files).toHaveLength(0)

    expect(
      await pill.evaluate(() => {
        const values = Reflect.get(window, 'observations') as { state: string }[]

        return {
          cancelled: values.some((item) => item.state === 'cancelled'),
          transcribed: values.some((item) => item.state === 'transcribing'),
        }
      }),
    ).toEqual({ cancelled: true, transcribed: false })
  } finally {
    await fixture.close(app)
  }
})

test('frequency bars follow fake microphone audio and idle has no bars or animation loop', async () => {
  const userData = await temporaryUserData()
  const fixture = await configuredCapture(userData)
  const app = fixture.app

  try {
    const pill = await windowByTitle(app, 'OpenYap Pill')

    await pill.emulateMedia({ reducedMotion: 'reduce' })

    await pill.evaluate(() => {
      Object.assign(window, { audioFrames: 0 })

      const original = window.requestAnimationFrame.bind(window)

      window.requestAnimationFrame = (callback) => {
        Reflect.set(window, 'audioFrames', Number(Reflect.get(window, 'audioFrames')) + 1)

        return original(callback)
      }
    })

    await pill.waitForTimeout(300)
    await expect(pill.locator('.audio-bar')).toHaveCount(0)
    expect(await pill.evaluate(() => Reflect.get(window, 'audioFrames'))).toBe(0)

    expect(
      await pill.evaluate(
        () =>
          document.getAnimations().filter((animation) => animation.playState === 'running').length,
      ),
    ).toBe(0)

    await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
    await audioStarted(pill)
    await audioAudible(pill)

    const samples: number[][] = []

    for (let sample = 0; sample < 25; sample++) {
      samples.push(
        await pill
          .locator('.audio-bar')
          .evaluateAll((bars) => bars.map((bar) => bar.getBoundingClientRect().height)),
      )

      await pill.waitForTimeout(80)
    }

    expect(samples.every((sample) => sample.length === 10)).toBe(true)

    const maximum = Math.max(...samples.flat())

    const spread = Math.max(
      ...Array.from({ length: 10 }, (_, index) => {
        const values = samples.map((sample) => sample[index] ?? 0)

        return Math.max(...values) - Math.min(...values)
      }),
    )

    expect(maximum).toBeGreaterThan(5)
    expect(spread).toBeGreaterThan(0.5)

    console.log(
      `Live frequency bars, 25 samples over 2 s, reduced motion enabled: max=${maximum.toFixed(2)} px, largest band spread=${spread.toFixed(2)} px`,
    )

    await pill.getByRole('button', { name: 'Confirm recording' }).click()
    await expect(pill.locator('[data-presentation="idle"]')).toHaveCount(1)
    await pill.waitForTimeout(300)

    const frames = await pill.evaluate(() => Reflect.get(window, 'audioFrames'))

    await pill.waitForTimeout(300)
    expect(await pill.evaluate(() => Reflect.get(window, 'audioFrames'))).toBe(frames)
    await expect(pill.locator('.audio-bar')).toHaveCount(0)

    expect(
      await pill.evaluate(
        () =>
          document.getAnimations().filter((animation) => animation.playState === 'running').length,
      ),
    ).toBe(0)
  } finally {
    await fixture.close(app)
  }
})

test('the capsule body drags in recording and processing while the controls stay clickable', async () => {
  const userData = await temporaryUserData()
  const fixture = await configuredCapture(userData, true, true, 1000)
  const app = fixture.app

  try {
    const pill = await windowByTitle(app, 'OpenYap Pill')

    await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
    await audioStarted(pill)
    await audioAudible(pill)

    for (const kind of ['recording', 'processing']) {
      await expect(pill.locator(`[data-presentation="${kind}"]`)).toHaveCount(1)

      const before = await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .find((window) => window.getTitle() === 'OpenYap Pill')
          ?.getBounds(),
      )

      const box = await pill.locator('.capsule').boundingBox()

      if (!before || !box) throw new Error('Pill bounds missing')

      await pill.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await pill.mouse.down()
      await pill.mouse.move(box.x + box.width / 2 - 40, box.y + box.height / 2 - 30)
      await pill.mouse.up()

      await expect
        .poll(() =>
          app.evaluate(({ BrowserWindow }) => {
            const bounds = BrowserWindow.getAllWindows()
              .find((window) => window.getTitle() === 'OpenYap Pill')
              ?.getBounds()

            return bounds && { x: bounds.x, y: bounds.y }
          }),
        )
        .toEqual({ x: before.x - 40, y: before.y - 30 })

      if (kind === 'recording')
        await pill.getByRole('button', { name: 'Confirm recording' }).click()
    }

    await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
    await audioStarted(pill)
    await audioAudible(pill)
    await pill.getByRole('button', { name: 'Cancel recording' }).click()
    await expect(pill.locator('[data-state="recording"]')).toHaveCount(0)
    await expect(pill.locator('[data-session-id]')).toHaveCount(0, { timeout: 10_000 })
  } finally {
    await fixture.close(app)
  }
})

test('a recorder that stops on its own reports the failure and allows another recording', async () => {
  const userData = await temporaryUserData()
  const fixture = await configuredCapture(userData)
  const app = fixture.app

  try {
    const pill = await windowByTitle(app, 'OpenYap Pill')

    await pill.evaluate(() => {
      const start = MediaRecorder.prototype.start

      MediaRecorder.prototype.start = function (...args) {
        Reflect.set(window, 'activeRecorder', this)
        start.apply(this, args)
      }
    })

    await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
    await audioStarted(pill)
    await audioAudible(pill)

    await pill.evaluate(() => {
      ;(Reflect.get(window, 'activeRecorder') as MediaRecorder).stop()
    })

    await expect(pill.getByText('Microphone disconnected', { exact: true })).toBeVisible()
    await expect(pill.locator('[data-session-id]')).toHaveCount(0)
    expect(await readdir(join(userData, 'recordings')).catch(() => [])).toHaveLength(0)
    await pill.getByRole('button').click()
    await expect(pill.getByRole('button', { name: 'Confirm recording' })).toBeVisible()
  } finally {
    await fixture.close(app)
  }
})

test('hide idle reveals the pill for recording and processing, then hides after pasting', async () => {
  const userData = await temporaryUserData()

  await writeFile(
    join(userData, 'settings.json'),
    JSON.stringify({ hideIdlePill: true, recordingSound: 'off' }),
  )

  const fixture = await configuredCapture(userData, true, true, 1000)
  const app = fixture.app

  try {
    const pill = await windowByTitle(app, 'OpenYap Pill')
    const surface = pill.locator('.pill-surface')

    await expect(surface).toHaveAttribute('data-hidden', 'true')
    await expect(surface).toHaveAttribute('aria-hidden', 'true')
    await expect(surface).toHaveAttribute('inert', '')
    await expect(surface).toHaveCSS('opacity', '0')

    await pill.evaluate(() => {
      window.openyap.toggle()
    })

    await expect(pill.locator('[data-state="recording"]')).toHaveCount(1)
    await expect(surface).toHaveAttribute('data-hidden', 'false')
    await expect(surface).toHaveAttribute('aria-hidden', 'false')
    await expect(surface).not.toHaveAttribute('inert')
    await audioStarted(pill)
    await audioAudible(pill)
    await pill.getByRole('button', { name: 'Confirm recording' }).click()
    await expect(pill.locator('[data-presentation="processing"]')).toHaveCount(1)
    await expect(surface).toHaveAttribute('data-hidden', 'false')
    await expect(surface).toHaveAttribute('data-hidden', 'true', { timeout: 10_000 })
    await expect(pill.locator('[data-presentation="idle"]')).toHaveCount(1)
    await expect(surface).toHaveCSS('opacity', '0')
  } finally {
    await fixture.close(app)
  }
})
