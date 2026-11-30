import { execFile } from 'node:child_process'
import { mkdtemp, realpath, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isDeepStrictEqual, promisify } from 'node:util'
import { _electron, expect } from '@playwright/test'

const key = process.env.OPENYAP_GATEWAY_KEY

if (!key) throw new Error('Set OPENYAP_GATEWAY_KEY to measure real provider dictation')

const count = Number(process.env.OPENYAP_PERF_RUNS ?? 5)

if (!Number.isInteger(count) || count < 2)
  throw new Error('OPENYAP_PERF_RUNS must be an integer of at least 2')

const userData = await realpath(await mkdtemp(join(tmpdir(), 'openyap-perf-dictation-')))
const env = { ...process.env, OPENYAP_PLATFORM: 'clipboard-only' }

for (const name of [
  'ELECTRON_RUN_AS_NODE',
  'ELECTRON_RENDERER_URL',
  'OPENYAP_PERF',
  'OPENYAP_GATEWAY_KEY',
])
  delete env[name]
let app
let savedClipboard

async function readClipboard() {
  return app.evaluate(async ({ clipboard }) =>
    Promise.all(
      (await clipboard.read()).map((item) =>
        Promise.all(
          item.types.map(async (type) => {
            const value = await item.getType(type)

            return value instanceof Blob
              ? {
                  type,
                  kind: 'blob',
                  data: Buffer.from(await value.arrayBuffer()).toString('base64'),
                }
              : { type, kind: 'bookmark', data: value }
          }),
        ),
      ),
    ),
  )
}

const timings = []
let failures = 0

const summarize = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)

  return {
    median: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
    min: sorted[0],
    max: sorted.at(-1),
  }
}

try {
  const wav = join(userData, 'ten-seconds.wav')

  await promisify(execFile)('say', [
    '-r',
    '145',
    '-o',
    wav,
    '--data-format=LEI16@16000',
    'I use OpenYap to turn spoken ideas into clear written words. This is a ten second dictation measurement with a real transcription model and a real cleanup model.',
  ])

  await writeFile(join(userData, 'settings.json'), JSON.stringify({ dictionary: ['OpenYap'] }))

  app = await _electron.launch({
    args: [
      '.',
      `--user-data-dir=${userData}`,
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--no-sandbox',
      `--use-file-for-fake-audio-capture=${wav}`,
    ],
    env,
  })

  if ((await app.evaluate(({ app }) => app.getPath('userData'))) !== userData)
    throw new Error('userData isolation failed')

  savedClipboard = await readClipboard()

  async function windowByTitle(title) {
    let found

    await expect
      .poll(async () => {
        for (const page of app.windows()) if ((await page.title()) === title) found = page

        return Boolean(found)
      })
      .toBe(true)

    return found
  }

  const page = await windowByTitle('OpenYap')

  for (const role of ['Transcription', 'Cleanup']) {
    const card = page.locator(`[data-slot="card"][aria-label="${role}"]`)

    if (role === 'Transcription') {
      await card.getByLabel('New API key', { exact: true }).fill(key)
      await card.getByRole('button', { name: 'Add key', exact: true }).click()
      await expect(card.getByLabel('New API key', { exact: true })).toHaveValue('')
    } else
      await card
        .getByLabel('Stored key', { exact: true })
        .selectOption({ label: `••••${key.slice(-4)}` })

    await card.getByRole('button', { name: 'Load models', exact: true }).click()

    await expect
      .poll(() => card.locator('datalist option').count(), { timeout: 30_000 })
      .toBeGreaterThan(0)

    const ids = await card
      .locator('datalist option')
      .evaluateAll((options) => options.map((option) => option.value))

    const requested =
      role === 'Transcription'
        ? process.env.OPENYAP_TRANSCRIPTION_MODEL
        : process.env.OPENYAP_CLEANUP_MODEL

    const preferred = role === 'Transcription' ? 'openai/whisper-1' : 'openai/gpt-4o-mini'
    const model = requested ?? (ids.includes(preferred) ? preferred : ids[0])

    if (!model || !ids.includes(model))
      throw new Error(`Requested ${role} model is absent from the live Gateway list`)

    await card.getByLabel('Model', { exact: true }).fill(model)
    await card.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(card.getByRole('status')).toHaveText('Saved')
    await expect(card.getByRole('button', { name: 'Save', exact: true })).toBeEnabled()
    console.log(`${role}: gateway ${model}`)
  }

  const pill = await windowByTitle('OpenYap Pill')

  await pill.evaluate(() => {
    window.dictationPerf = { events: [], stops: [] }

    window.addEventListener(
      'pointerup',
      (event) => {
        if (
          event.target instanceof Element &&
          event.target.closest('[aria-label="Confirm recording"]')
        )
          window.dictationPerf.stops.push(performance.now())
      },
      true,
    )

    window.openyap.onSessions((sessions) => {
      for (const session of sessions) {
        if (
          !window.dictationPerf.events.some(
            (item) => item.id === session.id && item.state === session.state,
          )
        )
          window.dictationPerf.events.push({
            id: session.id,
            state: session.state,
            at: performance.now(),
            finalText: 'finalText' in session ? session.finalText : null,
            error: 'error' in session ? session.error : null,
          })
      }
    })
  })

  console.log(
    `${count} runs; real Gateway providers; 10 s macOS speech capture per run; no latency fail limit`,
  )

  console.log(
    'Stage times use sessions IPC received by the pill. Stop-to-delivered includes audio saving, provider calls, delivery with clipboard restoration, IPC, and clipboard restore verification. The network is expected to dominate; no limiter has been profiled.',
  )

  for (let run = 0; run < count; run++) {
    await pill.getByRole('button', { name: 'Start recording', exact: true }).click()

    await pill.waitForFunction(
      (expected) =>
        performance
          .getEntriesByType('mark')
          .filter((entry) => entry.name.startsWith('openyap:media-start:')).length === expected,
      run + 1,
    )

    await pill.waitForTimeout(10_000)
    await pill.getByRole('button', { name: 'Confirm recording' }).click()

    await pill.waitForFunction(
      (index) => {
        const recording = window.dictationPerf.events.filter((item) => item.state === 'recording')[
          index
        ]

        return window.dictationPerf.events.some(
          (item) => item.id === recording?.id && ['delivered', 'failed'].includes(item.state),
        )
      },
      run,
      { timeout: 180_000 },
    )

    const stages = await pill.evaluate((index) => {
      const recording = window.dictationPerf.events.filter((item) => item.state === 'recording')[
        index
      ]

      const events = window.dictationPerf.events.filter((item) => item.id === recording?.id)
      const failed = events.find((item) => item.state === 'failed')

      if (failed) throw new Error(failed.error)

      const at = (state) => events.find((item) => item.state === state)?.at
      const delivered = events.find((item) => item.state === 'delivered')

      if (!delivered) throw new Error('Delivery was not observed')

      return {
        stop: window.dictationPerf.stops[index],
        transcription: at('cleaning') - at('transcribing'),
        cleanup: at('ready') - at('cleaning'),
        finalText: delivered.finalText,
      }
    }, run)

    if (typeof stages.finalText !== 'string' || !stages.finalText.trim())
      throw new Error('Delivered text is empty')
    if (!stages.finalText.includes('OpenYap'))
      throw new Error('Delivered text is missing the dictionary word OpenYap')
    if (!isDeepStrictEqual(await readClipboard(), savedClipboard))
      throw new Error('Original clipboard was not restored')

    const observed = await pill.evaluate(() => performance.now())

    const timing = {
      stopToDelivered: observed - stages.stop,
      transcription: stages.transcription,
      cleanup: stages.cleanup,
    }

    if (Object.values(timing).some((value) => !Number.isFinite(value) || value < 0))
      throw new Error('Missing timing observation')

    timings.push(timing)
    console.log(`Run ${run + 1}/${count}, ms: ${JSON.stringify(timing)}`)
  }

  const files = await readdir(join(userData, 'recordings'))

  if (files.length !== 0) throw new Error('Successful dictation retained audio')

  const work = await pill.evaluate(() => ({
    transcribed: window.dictationPerf.events.filter((item) => item.state === 'cleaning').length,
    delivered: window.dictationPerf.events.filter((item) => item.state === 'delivered').length,
    audible: performance
      .getEntriesByType('mark')
      .filter((entry) => entry.name.startsWith('openyap:audio-signal:')).length,
  }))

  if (work.transcribed !== count || work.delivered !== count || work.audible !== count)
    throw new Error('Audible recording or provider work is missing')

  console.log(
    `Transcribed: ${work.transcribed}; delivered: ${work.delivered}; audible: ${work.audible}; retained audio files: ${files.length}`,
  )

  for (const metric of ['stopToDelivered', 'transcription', 'cleanup'])
    console.log(
      `${metric}, ms, ${count} completed recordings: ${JSON.stringify(summarize(timings.map((timing) => timing[metric])))}`,
    )
} catch (error) {
  failures++
  process.exitCode = 1

  console.error(
    error instanceof Error ? error.message.replaceAll(key, '••••') : 'Dictation measurement failed',
  )
} finally {
  console.log(`Completed recordings: ${timings.length}/${count}; failed runs/setup: ${failures}`)

  if (app) {
    try {
      if (savedClipboard)
        await app.evaluate(async ({ clipboard, ClipboardItem }, items) => {
          const values = items.filter((item) => item.length > 0)

          if (!values.length) {
            clipboard.clear()

            return
          }

          await clipboard.write(
            values.map(
              (item) =>
                new ClipboardItem(
                  Object.fromEntries(
                    item.map((value) => [
                      value.type,
                      value.kind === 'bookmark'
                        ? value.data
                        : new Blob([Uint8Array.from(Buffer.from(value.data, 'base64'))]),
                    ]),
                  ),
                ),
            ),
          )
        }, savedClipboard)
    } finally {
      await app.close()
    }
  }

  await rm(userData, { recursive: true, force: true })
}
