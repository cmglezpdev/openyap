import { _electron } from '@playwright/test'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { providerServer } from '../src/main/providers/test-server.ts'
import {
  configureCompatible,
  restoreClipboard,
  saveClipboard,
} from '../tests/e2e/provider-helpers.ts'
import { openMainWindow, windowByTitle } from '../tests/e2e/helpers.ts'

// The plan's gate: pill animation frame time during a recording. Fail below 60 frames per second.
const medianLimitMs = 16.9
const slowFrameMs = 25
const slowShareLimit = 0.01
const recordingMs = 6000

const userData = await realpath(await mkdtemp(join(tmpdir(), 'openyap-perf-pill-frames-')))

const env = {
  ...process.env,
  OPENYAP_PLATFORM: 'clipboard-only',
  OPENYAP_ACCESSIBILITY: 'granted',
}

for (const name of ['ELECTRON_RUN_AS_NODE', 'ELECTRON_RENDERER_URL', 'OPENYAP_PERF'])
  delete env[name]

// A visible window: a hidden or invisible one would be throttled and would measure nothing.
delete env.OPENYAP_BACKGROUND

const server = await providerServer('openai-compatible', { delay: 1500 })
let app
let savedClipboard
let failures = 0

const round = (value) => Math.round(value * 100) / 100

function summarize(frames) {
  const sorted = frames.map((frame) => frame.d).sort((a, b) => a - b)
  const at = (share) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))]
  const slow = sorted.filter((value) => value > slowFrameMs).length

  return {
    frames: sorted.length,
    median: round(at(0.5)),
    p95: round(at(0.95)),
    p99: round(at(0.99)),
    max: round(sorted.at(-1)),
    over16_9: sorted.filter((value) => value > medianLimitMs).length,
    over25: slow,
    over25Share: round((slow / sorted.length) * 100),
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

  const pill = await windowByTitle(app, 'OpenYap Pill')

  savedClipboard = await saveClipboard(app)
  await configureCompatible(await windowByTitle(app, 'OpenYap'), server.url, 'pill-frames-key-1234')
  await pill.getByRole('button', { name: 'Start recording', exact: true }).waitFor()
  await pill.waitForTimeout(1500)

  // Is this a measurement of the animation or of a throttled, hidden or occluded window?
  const environment = await app.evaluate(({ BrowserWindow, screen }) => {
    const window = BrowserWindow.getAllWindows().find((item) => item.getTitle() === 'OpenYap Pill')
    const display = screen.getDisplayMatching(window.getBounds())

    return {
      visible: window.isVisible(),
      minimized: window.isMinimized(),
      opacity: window.getOpacity(),
      bounds: window.getBounds(),
      displayHz: display.displayFrequency,
      displayScale: display.scaleFactor,
      displayCount: screen.getAllDisplays().length,
    }
  })

  const page = await pill.evaluate(() => ({
    visibilityState: document.visibilityState,
    hidden: document.hidden,
  }))

  console.log(`Window: ${JSON.stringify(environment)}`)
  console.log(`Page: ${JSON.stringify(page)}`)

  if (!environment.visible || environment.opacity !== 1 || environment.minimized)
    throw new Error('Pill window is not visible, so the frames would be throttled')
  if (page.hidden || page.visibilityState !== 'visible')
    throw new Error('Pill page is hidden, so requestAnimationFrame would be throttled')

  await pill.evaluate(() => {
    const probe = {
      frames: [],
      last: 0,
      stop: false,
      marks: {},
      clicks: [],
      bars: new Set(),
      running: 0,
    }

    window.frameProbe = probe

    function tick(timestamp) {
      if (probe.last) probe.frames.push({ t: timestamp, d: timestamp - probe.last })

      probe.last = timestamp

      // Proof that the frames carried the animation: the bars moved and animations were running.
      if (probe.frames.length % 8 === 0) {
        const bars = document.querySelectorAll('.audio-bar')

        for (const bar of bars) probe.bars.add(getComputedStyle(bar).transform)
        probe.running = Math.max(probe.running, document.getAnimations().length)
      }

      if (!probe.stop) requestAnimationFrame(tick)
    }

    window.addEventListener(
      'pointerup',
      () => {
        probe.clicks.push(performance.now())
      },
      true,
    )

    // Names what ran during a long frame, so a slow frame is explained and not just counted.
    probe.long = []

    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        probe.long.push({
          start: entry.startTime,
          duration: entry.duration,
          blocking: entry.blockingDuration,
          style: entry.renderStart ? entry.styleAndLayoutStart - entry.renderStart : 0,
          scripts: entry.scripts.map(
            (script) =>
              `${script.invoker || script.name} ${script.sourceFunctionName || ''} ${script.sourceURL.split('/').at(-1)} ${Math.round(script.duration)}ms`,
          ),
        })
    }).observe({ type: 'long-animation-frame', buffered: true })

    requestAnimationFrame(tick)
  })

  // Idle first. Nothing animates, so this is how fast the window can present at all.
  await pill.waitForTimeout(2500)

  await pill.evaluate(() => {
    window.frameProbe.marks.idleEnd = performance.now()
  })

  await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
  await pill.locator('[data-presentation="recording"]').waitFor()

  await pill.waitForFunction(() =>
    performance
      .getEntriesByType('mark')
      .some((entry) => entry.name.startsWith('openyap:audio-signal:')),
  )

  await pill.waitForTimeout(recordingMs)

  await pill.evaluate(() => {
    window.frameProbe.marks.recordingEnd = performance.now()
  })

  await pill.getByRole('button', { name: 'Confirm recording' }).click()
  await pill.locator('[data-presentation="idle"]').waitFor({ timeout: 15000 })
  await pill.waitForTimeout(1200)

  const probe = await pill.evaluate(() => {
    window.frameProbe.stop = true

    const { frames, marks, clicks, bars, running, long } = window.frameProbe

    return {
      frames,
      marks,
      clicks,
      long,
      distinctBarTransforms: bars.size,
      maxAnimations: running,
    }
  })

  const { frames, marks, clicks } = probe
  const [startClick] = clicks
  const between = (from, to) => frames.filter((frame) => frame.t >= from && frame.t < to)
  const idle = between(0, marks.idleEnd)
  const spring = between(startClick, startClick + 800)
  const recording = between(startClick, marks.recordingEnd)
  const everything = frames.slice(1)

  const expectedMs = 1000 / environment.displayHz

  console.log(
    `Built app, visible pill, fake microphone, requestAnimationFrame timestamp deltas; display ${environment.displayHz} Hz (${round(expectedMs)} ms)`,
  )

  const rows = [
    ['idle, no animation (baseline for what the window can present)', idle],
    ['idle to recording spring, first 800 ms after the click', spring],
    [`recording, click to ${recordingMs / 1000} s later`, recording],
    ['whole dictation, idle to recording to processing to idle', everything],
  ]

  for (const [label, rowFrames] of rows)
    console.log(`${label}: ${JSON.stringify(summarize(rowFrames))}`)

  const total = summarize(everything)
  const baseline = summarize(idle)

  const slowest = everything
    .filter((frame) => frame.d > slowFrameMs)
    .map((frame) => {
      const label =
        frame.t < marks.idleEnd
          ? 'idle'
          : frame.t < marks.recordingEnd
            ? 'recording'
            : 'after confirm'

      const cause = probe.long.find(
        (entry) => entry.start <= frame.t && entry.start + entry.duration >= frame.t - 2,
      )

      return `${label} +${Math.round(frame.t - startClick)} ms from the start click, frame ${round(frame.d)} ms${cause ? `, long frame ${Math.round(cause.duration)} ms in ${cause.scripts.join('; ') || 'no script'}` : ''}`
    })

  console.log(`Frames over ${slowFrameMs} ms:\n  ${slowest.join('\n  ') || 'none'}`)

  console.log(
    `Proof the frames carried the animation: ${probe.distinctBarTransforms} distinct bar transforms sampled, up to ${probe.maxAnimations} running animations, recording lasted ${round(marks.recordingEnd - startClick)} ms`,
  )

  console.log(
    `Cap check: idle median ${baseline.median} ms against ${round(expectedMs)} ms for ${environment.displayHz} Hz, recording median ${summarize(recording).median} ms. A median near the refresh interval in both rows means the display caps it and the animation adds nothing.`,
  )

  if (recording.length < 300 || probe.distinctBarTransforms < 5)
    throw new Error('Too few frames or no moving bars, the sample did not cover a recording')

  if (Math.abs(baseline.median - expectedMs) > 2)
    throw new Error(
      `Idle frames run at ${baseline.median} ms, not the ${round(expectedMs)} ms of the display: the window is throttled or the refresh rate is misreported`,
    )

  const slowShare = total.over25 / total.frames

  console.log(
    `Gate: median ${total.median} ms (limit ${medianLimitMs}), frames over ${slowFrameMs} ms ${total.over25} of ${total.frames} = ${total.over25Share}% (limit ${slowShareLimit * 100}%)`,
  )

  if (total.median > medianLimitMs || slowShare > slowShareLimit) {
    failures++
    console.log('FAIL')
  } else console.log('PASS')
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
