import { _electron } from '@playwright/test'
import { mkdtemp, realpath, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { providerServer } from '../src/main/providers/test-server.ts'
import {
  configureCompatible,
  restoreClipboard,
  saveClipboard,
} from '../tests/e2e/provider-helpers.ts'
import { openMainWindow, windowByTitle } from '../tests/e2e/helpers.ts'

const userData = await realpath(await mkdtemp(join(tmpdir(), 'openyap-perf-pill-')))
const env = { ...process.env, OPENYAP_PLATFORM: 'clipboard-only' }

for (const name of ['ELECTRON_RUN_AS_NODE', 'ELECTRON_RENDERER_URL', 'OPENYAP_PERF'])
  delete env[name]
const count = 11
let app
let savedClipboard
const server = await providerServer('openai-compatible', { delay: 2000 })
let failures = 0
const times = []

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
  app = await _electron.launch({
    args: [
      '.',
      `--user-data-dir=${userData}`,
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
    env,
  })

  if ((await app.evaluate(({ app }) => app.getPath('userData'))) !== userData)
    throw new Error('userData isolation failed')

  await openMainWindow(app)

  let pill
  const deadline = Date.now() + 10000

  while (!pill && Date.now() < deadline) {
    for (const window of app.windows()) if ((await window.title()) === 'OpenYap Pill') pill = window
    if (!pill) await new Promise((resolve) => setTimeout(resolve, 25))
  }

  if (!pill) throw new Error('Pill window missing')

  savedClipboard = await saveClipboard(app)
  await configureCompatible(await windowByTitle(app, 'OpenYap'), server.url, 'pill-perf-key-1234')
  await pill.getByRole('button').waitFor()

  await pill.evaluate(() => {
    window.pillPerf = {
      clicks: [],
      recording: [],
      delivered: [],
      failures: [],
      streams: [],
      microphones: [],
      mediaCalls: [],
      frames: 0,
    }

    window.addEventListener(
      'pointerup',
      () => {
        window.pillPerf.clicks.push(performance.now())
      },
      true,
    )

    window.openyap.onSessions((sessions) => {
      for (const session of sessions) {
        if (session.state === 'delivered' && !window.pillPerf.delivered.includes(session.id))
          window.pillPerf.delivered.push(session.id)
        if (session.state === 'failed' && !window.pillPerf.failures.includes(session.id))
          window.pillPerf.failures.push(session.id)
        if (
          session.state === 'recording' &&
          !window.pillPerf.recording.some((item) => item.id === session.id)
        ) {
          window.pillPerf.recording.push({ id: session.id, at: performance.now() })
        }
      }
    })

    const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)

    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const requestedAt = performance.now()
      const stream = await getUserMedia(constraints)

      window.pillPerf.microphones.push({ requestedAt, readyAt: performance.now() })
      window.pillPerf.streams.push(stream)

      return stream
    }

    const start = MediaRecorder.prototype.start

    MediaRecorder.prototype.start = function (...args) {
      window.pillPerf.mediaCalls.push(performance.now())

      return start.apply(this, args)
    }

    const requestFrame = window.requestAnimationFrame.bind(window)

    window.requestAnimationFrame = (callback) => {
      window.pillPerf.frames++

      return requestFrame(callback)
    }
  })

  const rendererPid = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((window) => window.getTitle() === 'OpenYap Pill')
      ?.webContents.getOSProcessId(),
  )

  async function sampleActiveCpu(kind, intervals, intervalMs) {
    await app.evaluate(({ app }) => app.getAppMetrics())

    const samples = []

    for (let sample = 0; sample < intervals; sample++) {
      await pill.waitForTimeout(intervalMs)
      if ((await pill.locator(`[data-presentation="${kind}"]`).count()) !== 1)
        throw new Error(`${kind} ended before CPU sample`)

      const cpu = await app.evaluate(
        ({ app }, pid) =>
          app.getAppMetrics().find((metric) => metric.pid === pid)?.cpu.percentCPUUsage,
        rendererPid,
      )

      if (cpu === undefined || !Number.isFinite(cpu)) throw new Error(`${kind} CPU metric missing`)

      samples.push(cpu)

      console.log(
        `${kind} renderer CPU sample ${sample + 1}/${intervals}, app.getAppMetrics(): ${cpu.toFixed(4)}%`,
      )
    }

    console.log(
      `${kind} renderer CPU %, ${intervals} x ${intervalMs} ms, no fail limit: ${JSON.stringify(summarize(samples))}`,
    )
  }

  console.log(
    'Built app, fake microphone, pointerup to sessions IPC and MediaRecorder start event; 1 first + 10 warm runs; recording limit 150 ms',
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

    const timing = await pill.evaluate((index) => {
      const recording = window.pillPerf.recording[index]
      const click = window.pillPerf.clicks[index * 2]

      if (!recording || click === undefined) throw new Error('Missing recording or click')

      const started = performance.getEntriesByName(`openyap:media-start:${recording.id}`)[0]

      if (!started) throw new Error('MediaRecorder never started')

      const microphone = window.pillPerf.microphones[index]

      return {
        recording: recording.at - click,
        media: started.startTime - click,
        getUserMedia: microphone.readyAt - microphone.requestedAt,
        mediaCall: window.pillPerf.mediaCalls[index] - click,
      }
    }, run)

    times.push(timing)
    if (timing.recording < 0 || timing.recording > 150 || timing.media < timing.recording)
      failures++

    console.log(
      `Run ${run + 1}/${count}${run === 0 ? ' first' : ' warm'}: recording=${timing.recording.toFixed(2)} ms, media=${timing.media.toFixed(2)} ms, getUserMedia=${timing.getUserMedia.toFixed(2)} ms, start-call=${timing.mediaCall.toFixed(2)} ms`,
    )

    await pill.waitForTimeout(700)
    if (run === count - 1) await sampleActiveCpu('recording', 6, 300)

    await pill.getByRole('button', { name: 'Confirm recording' }).click()
    await pill.locator('[data-state="recording"]').waitFor({ state: 'detached' })
    if (run === count - 1) await sampleActiveCpu('processing', 5, 250)
  }

  await pill.waitForFunction(() => document.querySelectorAll('[data-session-id]').length === 0)

  const files = await readdir(join(userData, 'recordings'))

  const transcriptions = server.requests.filter(
    (request) => request.path === '/audio/transcriptions',
  )

  const sizes = transcriptions.map((request) => Buffer.byteLength(request.body))

  const completed = await pill.evaluate(() => ({
    delivered: window.pillPerf.delivered.length,
    failed: window.pillPerf.failures.length,
  }))

  if (
    files.length !== 0 ||
    transcriptions.length !== count ||
    completed.delivered !== count ||
    completed.failed ||
    sizes.some((size) => size <= 1024) ||
    transcriptions.some((request) => !request.body.includes('audio.webm'))
  )
    throw new Error('Delivered recording work or audio deletion is missing')

  const tracksEnded = await pill.evaluate(
    () =>
      window.pillPerf.streams.length === 11 &&
      window.pillPerf.streams.every((stream) =>
        stream.getTracks().every((track) => track.readyState === 'ended'),
      ),
  )

  if (!tracksEnded) throw new Error('Microphone stream not released')

  for (const [label, runs] of [
    ['all', times],
    ['warm', times.slice(1)],
  ]) {
    console.log(
      `${label} recording ms: ${JSON.stringify(summarize(runs.map((item) => item.recording)))}`,
    )

    console.log(
      `${label} media start-event ms: ${JSON.stringify(summarize(runs.map((item) => item.media)))}`,
    )

    console.log(
      `${label} media start-call ms: ${JSON.stringify(summarize(runs.map((item) => item.mediaCall)))}`,
    )
  }

  console.log(
    `Completed provider uploads: ${transcriptions.length}; retained audio files: ${files.length}; multipart bytes min=${Math.min(...sizes)}, max=${Math.max(...sizes)}; all microphone tracks ended=${tracksEnded}`,
  )

  await pill.waitForTimeout(3000)

  const pid = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((window) => window.getTitle() === 'OpenYap Pill')
      ?.webContents.getOSProcessId(),
  )

  const mainPid = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((window) => window.getTitle() === 'OpenYap')
      ?.webContents.getOSProcessId(),
  )

  if (!pid || pid === mainPid) throw new Error('Pill renderer process is not isolated')

  const frameBaseline = await pill.evaluate(() => window.pillPerf.frames)

  await app.evaluate(({ app }) => app.getAppMetrics())

  const cpu = []

  for (let sample = 0; sample < 6; sample++) {
    await pill.waitForTimeout(2000)

    const value = await app.evaluate(
      ({ app }, pid) =>
        app.getAppMetrics().find((metric) => metric.pid === pid)?.cpu.percentCPUUsage,
      pid,
    )

    if (value === undefined || !Number.isFinite(value))
      throw new Error('Pill process CPU metric missing')

    cpu.push(value)

    console.log(
      `Idle CPU sample ${sample + 1}/6, renderer pid=${pid}, app.getAppMetrics(): ${value.toFixed(4)}%`,
    )
  }

  const idleFrames = await pill.evaluate(
    (baseline) => window.pillPerf.frames - baseline,
    frameBaseline,
  )

  console.log(
    `Idle CPU %, 3 s settle then 6 x 2 s intervals: ${JSON.stringify(summarize(cpu))}; idle requestAnimationFrame calls=${idleFrames}`,
  )

  if (Math.max(...cpu) > 1 || idleFrames !== 0) failures++

  console.log(`Failed runs/checks: ${failures}; captures: ${count}/${count}`)
} catch (error) {
  failures++
  console.error(error)
} finally {
  if (app) {
    try {
      if (savedClipboard) await restoreClipboard(app, savedClipboard)
    } finally {
      await app.close()
    }
  }

  await server.close()
  await rm(userData, { recursive: true, force: true })
}

if (failures) process.exitCode = 1
