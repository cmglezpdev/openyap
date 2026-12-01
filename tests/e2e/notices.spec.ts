import { captureEvidence, writeEvidence } from './evidence'
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { providerServer } from '@main/providers/test-server'
import { silenceThreshold } from '@renderer/pill/audio-level'
import {
  audioAudible,
  audioStarted,
  cleanup,
  launch,
  observe,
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

  if (configure)
    await configureCompatible(page, server.url, 'notice-fixture-key-5678', ['Transcription'])

  await observe(pill)

  return {
    userData,
    server,
    app,
    page,
    pill,
    async files() {
      return readdir(join(userData, 'recordings')).catch((error: unknown) => {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []

        throw error
      })
    },
    async record(audible = true) {
      await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
      await audioStarted(pill)
      if (audible) await audioAudible(pill)
      else
        await expect
          .poll(() => pill.evaluate(() => Number(Reflect.get(window, 'microphoneTonePeak'))))
          .toBeGreaterThan(silenceThreshold)

      await pill.getByRole('button', { name: 'Confirm recording' }).click()
    },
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

async function observedPeak(pill: Page): Promise<number> {
  return pill.evaluate(() => {
    const entry = performance
      .getEntriesByType('mark')
      .find((mark) => mark.name.startsWith('openyap:audio-peak:'))

    if (!(entry instanceof PerformanceMark) || typeof entry.detail !== 'number')
      throw new Error('Missing capture peak measurement')

    return entry.detail
  })
}

test('the pill is disabled on first launch, shows setup help, records nothing, and enables when transcription is saved', async () => {
  const h = await scenario({}, false)

  try {
    const capsule = h.pill.locator('.capsule')

    await expect(capsule).toHaveAttribute('aria-disabled', 'true')
    await expect(capsule).toHaveClass(/disabled/)
    await captureEvidence(h.pill, 'p4-pill-disabled.png')

    const initial = await h.app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((window) => window.getTitle() === 'OpenYap Pill')
        ?.getBounds(),
    )

    await capsule.hover()

    await expect(h.pill.getByRole('status')).toHaveText(
      'Set up a transcription API key in Settings first.',
    )

    await expect(h.pill.getByText('Error', { exact: true })).toHaveCount(0)
    await h.pill.waitForTimeout(250)
    await expect(h.pill.getByRole('status')).toBeVisible()
    await captureEvidence(h.pill, 'p4-pill-setup-popup.png', { animations: 'disabled' })

    await h.app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find((window) => window.getTitle() === 'OpenYap')
        ?.hide()
    })

    await capsule.click({ force: true })

    // Background runs never take focus, so they check that Settings is shown again. CI runs visible and checks focus.
    const focusable = process.env.OPENYAP_E2E_VISIBLE === '1'

    await expect
      .poll(() =>
        h.app.evaluate(({ BrowserWindow }, focusable) => {
          const settings = BrowserWindow.getAllWindows().find(
            (window) => window.getTitle() === 'OpenYap',
          )

          return focusable ? settings?.isFocused() : settings?.isVisible()
        }, focusable),
      )
      .toBe(true)

    expect(
      await h.pill.evaluate(() =>
        Reflect.get(window, 'observations').some(
          (item: { state: string }) => item.state === 'recording',
        ),
      ),
    ).toBe(false)

    expect(await h.files()).toEqual([])
    expect(h.server.requests).toHaveLength(0)
    await configureCompatible(h.page, h.server.url, 'notice-fixture-key-5678', ['Transcription'])
    await expect(capsule).toHaveAttribute('data-configured', 'true')
    await expect(capsule).toHaveAttribute('aria-disabled', 'false')
    await expect(h.pill.getByRole('status')).toHaveCount(0)

    await expect
      .poll(() =>
        h.app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()
            .find((window) => window.getTitle() === 'OpenYap Pill')
            ?.getBounds(),
        ),
      )
      .toEqual(initial)
  } finally {
    await h.close()
  }
})

test('with transcription configured and cleanup not configured, a recording delivers raw text and keeps the audio', async () => {
  const h = await scenario({ rawText: 'Raw transcript from the provider.' })

  try {
    await h.record()

    await expect
      .poll(() =>
        h.pill.evaluate(() =>
          Reflect.get(window, 'observations').some(
            (item: { state: string }) => item.state === 'delivered',
          ),
        ),
      )
      .toBe(true)

    expect(
      await h.app.evaluate(
        async ({ clipboard }) => (await clipboard.readText()) === 'OpenYap E2E clipboard sentinel',
      ),
    ).toBe(true)

    await expect.poll(h.files).toHaveLength(1)

    expect(
      h.server.requests.filter((request) => request.path === '/audio/transcriptions'),
    ).toHaveLength(1)

    expect(
      h.server.requests.filter((request) => request.path === '/chat/completions'),
    ).toHaveLength(0)

    await expect(h.pill.getByRole('alert')).toHaveCount(0)

    const tonePeak = await observedPeak(h.pill)

    expect(tonePeak).toBeGreaterThan(silenceThreshold)

    console.log(
      `Default fake microphone tone peak: ${tonePeak}; silence threshold: ${silenceThreshold}`,
    )
  } finally {
    await h.close()
  }
})

test('clearing a saved cleanup model makes the next recording deliver the raw transcript', async () => {
  const h = await scenario({ rawText: 'Raw transcript from the provider.' }, false)

  try {
    await configureCompatible(h.page, h.server.url, 'notice-fixture-key-5678')

    const card = h.page.locator('[data-slot="card"][aria-label="Cleanup"]')

    await card.getByRole('button', { name: 'Clear', exact: true }).click()
    await expect(card.getByRole('status')).toHaveText('Cleared')
    await expect(card.getByRole('button', { name: 'Clear', exact: true })).toHaveCount(0)
    await h.record()

    await expect
      .poll(() =>
        h.pill.evaluate(() =>
          Reflect.get(window, 'observations').some(
            (item: { state: string }) => item.state === 'delivered',
          ),
        ),
      )
      .toBe(true)

    expect(
      await h.app.evaluate(
        async ({ clipboard }) => (await clipboard.readText()) === 'OpenYap E2E clipboard sentinel',
      ),
    ).toBe(true)

    expect(
      h.server.requests.filter((request) => request.path === '/chat/completions'),
    ).toHaveLength(0)
  } finally {
    await h.close()
  }
})

test('a transcription provider error shows the Error popup with its reason and keeps the audio', async () => {
  const h = await scenario({ transcriptionError: 'Transcription service rejected the request' })

  try {
    await h.record()

    await expect(h.pill.getByRole('alert')).toContainText(
      'Transcription service rejected the request',
    )

    await expect(h.pill.getByRole('img', { name: 'Error', exact: true })).toBeVisible()

    const files = await h.files()

    expect(files).toHaveLength(1)
    expect((await stat(join(h.userData, 'recordings', files[0] ?? ''))).size).toBeGreaterThan(1024)
    await expect(h.pill.locator('[data-presentation="idle"]')).toHaveCount(1)
    await h.pill.waitForTimeout(250)
    await captureEvidence(h.pill, 'p4-pill-error-popup.png', { animations: 'disabled' })
  } finally {
    await h.close()
  }
})

test('a silent capture shows No audio detected, sends no provider request, and leaves no audio file', async () => {
  const h = await scenario()

  try {
    expect(await h.app.evaluate(({ app }) => app.commandLine.hasSwitch('no-sandbox'))).toBe(false)

    expect(
      await h.app.evaluate(({ app, BrowserWindow }) => {
        const pid = BrowserWindow.getAllWindows()
          .find((window) => window.getTitle() === 'OpenYap Pill')
          ?.webContents.getOSProcessId()

        return app.getAppMetrics().find((metric) => metric.pid === pid)?.sandboxed
      }),
    ).toBe(true)

    await h.pill.evaluate(() => {
      const acquire = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)

      navigator.mediaDevices.getUserMedia = async (constraints) => {
        const microphone = await acquire(constraints)
        const context = new AudioContext()
        const source = context.createMediaStreamSource(microphone)
        const analyser = context.createAnalyser()

        source.connect(analyser)

        const samples = new Float32Array(analyser.fftSize)
        let frame = 0

        function observeTone(): void {
          analyser.getFloatTimeDomainData(samples)

          Reflect.set(
            window,
            'microphoneTonePeak',
            Math.max(
              Number(Reflect.get(window, 'microphoneTonePeak')) || 0,
              ...samples.map(Math.abs),
            ),
          )

          frame = requestAnimationFrame(observeTone)
        }

        observeTone()

        const gain = context.createGain()

        gain.gain.value = 0

        const destination = context.createMediaStreamDestination()

        source.connect(gain).connect(destination)

        for (const track of destination.stream.getTracks()) {
          const stop = track.stop.bind(track)

          track.stop = () => {
            cancelAnimationFrame(frame)
            stop()

            microphone.getTracks().forEach((input) => {
              input.stop()
            })

            void context.close()
          }
        }

        await context.resume()

        return destination.stream
      }
    })

    await h.record(false)
    await expect(h.pill.getByRole('alert')).toContainText('No audio detected')
    expect(h.server.requests.filter((request) => request.method === 'POST')).toHaveLength(0)
    expect(await h.files()).toEqual([])

    expect(
      await h.pill.evaluate(() =>
        Reflect.get(window, 'observations').some(
          (item: { state: string }) => item.state === 'cancelled',
        ),
      ),
    ).toBe(true)

    const silentPeak = await observedPeak(h.pill)

    expect(silentPeak).toBeLessThan(silenceThreshold)

    const tonePeak = await h.pill.evaluate(() => Number(Reflect.get(window, 'microphoneTonePeak')))

    expect(tonePeak).toBeGreaterThan(silenceThreshold)

    const measurement = {
      threshold: silenceThreshold,
      thresholdDbFS: 20 * Math.log10(silenceThreshold),
      defaultFakeDeviceTonePeak: tonePeak,
      silentCapturePeak: silentPeak,
      method:
        'The default fake microphone is acquired normally, then routed through a zero-gain Web Audio node. MediaRecorder and the AudioWorklet run unchanged. Electron sandbox stays enabled.',
    }

    await writeEvidence('p4-silence.txt', JSON.stringify(measurement, null, 2) + '\n')

    console.log(
      `Silent capture peak: ${silentPeak}; threshold: ${silenceThreshold}; sandbox enabled; provider POSTs: 0`,
    )
  } finally {
    await h.close()
  }
})
