import { _electron } from '@playwright/test'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const userData = await realpath(await mkdtemp(join(tmpdir(), 'openyap-profile-')))
const env = { ...process.env }

for (const key of ['ELECTRON_RUN_AS_NODE', 'ELECTRON_RENDERER_URL', 'OPENYAP_PERF']) delete env[key]
const app = await _electron.launch({
  args: [
    '.',
    `--user-data-dir=${userData}`,
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
  ],
  env,
})

try {
  let pill
  const deadline = Date.now() + 10000

  while (!pill && Date.now() < deadline) {
    for (const window of app.windows()) if ((await window.title()) === 'OpenYap Pill') pill = window
    if (!pill) await new Promise((resolve) => setTimeout(resolve, 25))
  }

  if (!pill) throw new Error('Pill window missing')

  await pill.getByRole('button').waitFor()

  const cdp = await pill.context().newCDPSession(pill)

  await cdp.send('Profiler.enable')
  await cdp.send('Profiler.start')
  await pill.getByRole('button').click()

  await pill.waitForFunction(() =>
    performance
      .getEntriesByType('mark')
      .some((entry) => entry.name.startsWith('openyap:media-start:')),
  )

  const { profile } = await cdp.send('Profiler.stop')
  const total = profile.samples.length

  const hot = profile.nodes
    .filter((node) => node.hitCount)
    .sort((a, b) => b.hitCount - a.hitCount)
    .slice(0, 8)
    .map((node) => ({
      function: node.callFrame.functionName,
      samples: node.hitCount,
      percentage: (100 * node.hitCount) / total,
    }))

  console.log(
    'Separate diagnostic run, built app, Chromium CPU Profiler from before click to MediaRecorder start event. Not used as a latency sample.',
  )

  console.log(
    JSON.stringify(
      { durationMs: (profile.endTime - profile.startTime) / 1000, totalSamples: total, hot },
      null,
      2,
    ),
  )

  console.log(
    await app.evaluate(({ app, systemPreferences }) => ({
      metrics: app
        .getAppMetrics()
        .map((metric) => ({ type: metric.type, cpu: metric.cpu.percentCPUUsage })),
      microphoneStatus: systemPreferences.getMediaAccessStatus('microphone'),
    })),
  )

  await pill.getByRole('button', { name: 'Confirm recording' }).click()
} finally {
  await app.close()
  await rm(userData, { recursive: true, force: true })
}
