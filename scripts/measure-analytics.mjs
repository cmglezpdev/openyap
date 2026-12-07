import './register-typescript.mjs'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir, cpus, loadavg } from 'node:os'
import { join } from 'node:path'
import { expect } from '@playwright/test'
import { launch, windowByTitle } from '../tests/e2e/helpers.ts'

const { seedUsage } = await import('../src/main/storage/usage-fixture.ts')
const userData = await realpath(await mkdtemp(join(tmpdir(), 'openyap-perf-analytics-')))
const expected = seedUsage(userData)
const times = []
let app

const stats = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)

  return {
    median: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
    min: sorted[0],
    max: sorted.at(-1),
  }
}

try {
  app = await launch(userData)

  const page = await windowByTitle(app, 'OpenYap')
  const errors = []

  page.on('pageerror', (error) => errors.push(error.message))

  console.log(
    `Built app, background mode, ${cpus().length} logical CPUs, load average ${loadavg()
      .map((value) => value.toFixed(2))
      .join(', ')}.`,
  )

  console.log(
    `Seed: ${JSON.stringify(expected)}; every record carries its text, ${(expected.totalWords / (expected.count / 2)).toFixed(1)} words on average per transcription; records spread across 365 local calendar dates; 20 fresh analytics mounts, no warm-up excluded; limit 500 ms on every run.`,
  )

  console.log(
    'Interval: native sidebar link click in the renderer through full listUsage IPC, SQLite read and target join, main output validation, serialization and renderer deserialization, selection and aggregation, React and Recharts rendering, two animation frames after all cards, chart bars and 10 table rows of the last 30 days exist, then capturePage completion. Excludes app startup, seed writes, Settings loading, physical pointer dispatch and focus change. Main window renderer reloads before each run to prevent retained page/cache results.',
  )

  for (let run = 0; run < 20; run++) {
    await page.evaluate(() => {
      location.hash = 'settings'
    })

    await page.reload()
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()

    const result = await app.evaluate(async ({ BrowserWindow }, expected) => {
      const window = BrowserWindow.getAllWindows().find((window) => window.getTitle() === 'OpenYap')

      if (!window) throw new Error('Main window missing')

      await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
        const link = document.querySelector('a[href="#analytics"]');
        if (!link) return reject(new Error('Analytics link missing'));
        performance.mark('openyap:analytics:navigate');
        const deadline = setTimeout(() => { observer.disconnect(); reject(new Error('Analytics did not paint within 10 seconds')); }, 10000);
        const ready = () => {
          if (!document.querySelector('[data-analytics-ready="true"]') || document.querySelectorAll('[data-usage-id]').length !== 10 || document.querySelectorAll('[data-slot="chart-bar"]').length < 2) return;
          observer.disconnect(); clearTimeout(deadline); requestAnimationFrame(() => requestAnimationFrame(resolve));
        };
        const observer = new MutationObserver(ready);
        observer.observe(document, { childList: true, subtree: true, attributes: true });
        link.click(); ready();
      })`)

      const capture = await window.webContents.capturePage(undefined, { stayHidden: true })

      if (capture.isEmpty()) throw new Error('Painted frame missing')

      const timing = await window.webContents.executeJavaScript(`(() => {
        const mark = name => performance.getEntriesByName('openyap:analytics:' + name).at(-1)?.startTime;
        const end = performance.now();
        const compute = performance.getEntriesByName('openyap:analytics:compute').at(-1)?.duration;
        const rows = [...document.querySelectorAll('[data-usage-id]')];
        return { totalMs: end - mark('navigate'), ipcMs: mark('received') - mark('request'), computeMs: compute,
          renderAndPaintMs: end - mark('computed'), range: document.querySelector('[data-testid="table-range"]')?.textContent,
          tableRows: rows.length, bars: document.querySelectorAll('[data-slot="chart-bar"]').length,
          days: document.querySelectorAll('[data-slot="card"] [role="gridcell"]').length };
      })()`)

      const shown = Number(timing.range?.split(' of ')[1]?.replaceAll(',', ''))

      // 30 of 365 days hold 822 of 10,000 requests, give or take the first and the last day.
      if (
        Math.abs(shown - (expected.count * 30) / 365) > expected.count / 365 ||
        timing.tableRows !== 10 ||
        timing.bars !== 30 ||
        timing.days < 365
      )
        throw new Error('Wrong or incomplete dashboard: ' + JSON.stringify(timing))
      if (BrowserWindow.getFocusedWindow() !== null) throw new Error('Background run took focus')

      return timing
    }, expected)

    times.push(result)
    console.log(`Run ${run + 1}/20: ${JSON.stringify(result)}`)

    if (run === 0 && process.argv.includes('--profile')) {
      const client = await page.context().newCDPSession(page)

      await client.send('Profiler.enable')
      await client.send('Profiler.start')
      await page.getByRole('button', { name: /^Date range/ }).click()
      await page.getByRole('button', { name: 'All time', exact: true }).click()
      await expect(page.getByTestId('total-requests')).toHaveText('10,000')

      const { profile } = await client.send('Profiler.stop')

      const profilePath = join(tmpdir(), 'openyap-analytics.cpuprofile')

      await writeFile(profilePath, JSON.stringify(profile))
      await client.detach()

      console.log(`Separate unreported filter render CPU profile saved to ${profilePath}.`)
    }
  }

  console.log(
    'Time in milliseconds: ' +
      JSON.stringify(
        Object.fromEntries(
          ['totalMs', 'ipcMs', 'computeMs', 'renderAndPaintMs'].map((key) => [
            key,
            stats(times.map((run) => run[key])),
          ]),
        ),
      ),
  )

  // Clicks a button and waits for two frames after the watched text changes.
  const press = (selector, watched) =>
    page.evaluate(
      async ([selector, watched]) => {
        const text = () => document.querySelector(watched)?.textContent
        const before = text()
        const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
        const start = performance.now()

        document.querySelector(selector).click()
        while (text() === before && performance.now() - start < 5000) await frame()
        await frame()
        await frame()

        return performance.now() - start
      },
      [selector, watched],
    )

  const range = '[data-testid="table-range"]'
  const steps = {}

  await page.getByRole('button', { name: /^Date range/ }).click()
  steps.allTime = await press('[aria-label="Presets"] button:nth-of-type(5)', range)
  await expect(page.getByTestId('table-range')).toHaveText('1 to 10 of 10,000')
  steps.metric = await press('[data-metric="cost"]', '[aria-label="Overview"] h2, [role="heading"]')
  steps.filterByModel = await press('[aria-label="Models"] button', range)
  steps.removeFilter = await press('[aria-label="Active filters"] button', range)
  steps.sortByCost = await press('th:last-child button', 'td:last-child')
  steps.nextPage = await press('[aria-label="Next page"]', range)

  console.log(
    `Interactions over all 10,000 requests, click to two frames after the page shows the result: ${JSON.stringify(steps)}`,
  )

  const slow = Object.values(steps).filter((ms) => ms > 500).length

  const failed = times.filter(
    (run) => !Number.isFinite(run.totalMs) || run.totalMs < 0 || run.totalMs > 500,
  ).length

  console.log(
    `Painted complete dashboards ${times.length}/20; renderer errors ${errors.length}; over-limit or invalid runs ${failed}; over-limit interactions ${slow}.`,
  )

  if (errors.length || failed || slow) {
    console.error(errors)
    process.exitCode = 1
  }
} finally {
  if (app) await app.close()

  await rm(userData, { recursive: true, force: true })
}
