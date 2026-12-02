import { expect, test } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import { providerServer } from '@main/providers/test-server'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { configureModels, saveClipboard, restoreClipboard } from './provider-helpers'
import { dictate, navigate } from './p8-helpers'
import { seedUsage } from '@main/storage/usage-fixture'

async function localGateway(app: ElectronApplication, url: string): Promise<void> {
  await app.evaluate((_electron, url) => {
    const original = globalThis.fetch

    globalThis.fetch = (input, options) => {
      const target = input instanceof Request ? input.url : String(input)

      return original(
        target.startsWith('https://ai-gateway.vercel.sh/v4/ai/')
          ? target.replace('https://ai-gateway.vercel.sh/v4/ai', url)
          : input,
        options,
      )
    }
  }, url)
}

async function configureGateway(page: Page, cleanup = false): Promise<void> {
  await configureModels(
    page,
    { provider: 'gateway', baseUrl: null },
    'analytics-gateway-fixture-1234',
    {
      transcription: 'openai/whisper-1',
      ...(cleanup ? { cleanup: 'openai/gpt-4o-mini' } : {}),
    },
  )
}

const total = (page: Page, metric: 'words' | 'minutes' | 'requests' | 'cost') =>
  page.getByTestId(`total-${metric}`)

const rows = (page: Page) => page.locator('[data-usage-id]')

async function expectAudioUsage(page: Page, dictations: number): Promise<void> {
  await expect(total(page, 'minutes')).toHaveText(/^\d+(?:\.\d+)? (?:s|min)$/)
  await expect(page.getByTestId('note-minutes')).toHaveText(/^\d:\d\d per dictation$/)
  await expect(page.getByTestId('words-per-minute')).toHaveText(/^[\d,]+$/)

  await expect(page.getByTestId('note-words')).toHaveText(
    `${dictations} ${dictations === 1 ? 'dictation' : 'dictations'}`,
  )
}

async function setRange(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: /^Date range/ }).click()

  await page
    .getByRole('dialog', { name: 'Date range' })
    .getByRole('button', { name, exact: true })
    .click()

  await expect(page.getByRole('dialog', { name: 'Date range' })).toHaveCount(0)
}

async function openFilters(page: Page) {
  await page.getByRole('button', { name: /^Filters/ }).click()

  const filters = page.getByRole('dialog', { name: 'Filters' })

  await expect(filters).toBeVisible()

  return filters
}

async function closeFilters(page: Page): Promise<void> {
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Filters' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Filters/ })).toBeFocused()
}

test('two dictations sum reported costs and a third missing cost lowers coverage, including after restart', async () => {
  // Three dictations and a restart took 29.7 s on a slow CI runner; the default limit is 30 s.
  test.setTimeout(60_000)

  const directory = await temporaryUserData()

  const options = {
    transcriptionCost: 0.01 as number | null,
    rawText: 'one two three',
    audioSeconds: null,
  }

  const server = await providerServer('gateway', options)
  let app = await launch(directory)
  const clipboard = await saveClipboard(app)

  try {
    await localGateway(app, server.url)

    let page = await windowByTitle(app, 'OpenYap')

    await configureGateway(page)
    await navigate(page, 'Analytics')
    await expect(page.getByText('Nothing recorded yet', { exact: true })).toBeVisible()

    const pill = await windowByTitle(app, 'OpenYap Pill')

    await dictate(pill)
    await expect(total(page, 'cost')).toHaveText('$0.0100')
    await expectAudioUsage(page, 1)
    options.transcriptionCost = 0.02
    await dictate(pill)
    await expect(total(page, 'cost')).toHaveText('$0.0300')
    await total(page, 'cost').hover()
    await expect(page.getByText('$0.03', { exact: true })).toBeVisible()
    await page.mouse.move(0, 0)
    await expectAudioUsage(page, 2)
    await expect(page.getByTestId('note-cost')).toHaveText('$0.0150 per dictation')

    options.transcriptionCost = null
    await dictate(pill)
    await expect(page.getByTestId('note-cost')).toHaveText('2 of 3 recorded')
    await expect(total(page, 'cost')).toHaveText('$0.0300')
    await expect(total(page, 'words')).toHaveText('9')
    await expectAudioUsage(page, 3)
    await expect(page.getByTestId('current-streak')).toHaveText('1 day')
    await expect(rows(page)).toHaveCount(3)

    expect(
      server.requests.filter((request) => request.path.endsWith('/transcription-model')),
    ).toHaveLength(3)

    const filters = await openFilters(page)

    await filters.getByRole('button', { name: /^Ranges/ }).click()

    const least = filters.getByRole('slider', { name: 'Cost, least' })

    await expect(least).toBeVisible()
    await least.focus()
    for (let step = 0; step < 6; step++) await page.keyboard.press('Shift+ArrowRight')
    await expect(page.getByTestId('filtered-requests')).toHaveText('1 of 3 requests')
    await closeFilters(page)
    await expect(total(page, 'requests')).toHaveText('1')
    await expect(total(page, 'cost')).toHaveText('$0.0200')
    await expect(rows(page)).toHaveCount(1)
    await rows(page).first().click()
    await expect(page.getByTestId('request-text')).toHaveText('one two three')
    await rows(page).first().click()
    await expect(page.getByTestId('request-text')).toHaveCount(0)
    await page.getByRole('button', { name: 'Remove Cost from $0.0120', exact: true }).click()
    await expect(total(page, 'requests')).toHaveText('3')

    await (await openFilters(page)).getByRole('button', { name: 'Not recorded' }).click()
    await closeFilters(page)
    await expect(total(page, 'cost')).toHaveText('–')
    await expect(rows(page)).toHaveCount(1)
    await restoreClipboard(app, clipboard)
    await app.close()
    app = await launch(directory)
    page = await windowByTitle(app, 'OpenYap')
    await navigate(page, 'Analytics')
    await expect(total(page, 'cost')).toHaveText('$0.0300')
    await expect(page.getByTestId('note-cost')).toHaveText('2 of 3 recorded')
    await expectAudioUsage(page, 3)

    console.log(
      'Two local Gateway SDK replies cost 0.01 + 0.02 USD; third omitted cost; dashboard persisted 0.03 USD, 2/3 coverage, 9 transcription words.',
    )
  } finally {
    await restoreClipboard(app, clipboard)
    await cleanup(app, directory)
    await server.close()
  }
})

test('failed cleanup writes no usage and Clean again writes one additional request on the same session', async () => {
  const directory = await temporaryUserData()

  const options = {
    transcriptionCost: 0.01,
    cleanupCost: 0.002,
    cleanupError: 'Unavailable' as string | undefined,
  }

  const server = await providerServer('gateway', options)
  const app = await launch(directory)
  const clipboard = await saveClipboard(app)

  try {
    await localGateway(app, server.url)

    const page = await windowByTitle(app, 'OpenYap')

    await configureGateway(page, true)
    await dictate(await windowByTitle(app, 'OpenYap Pill'))
    await navigate(page, 'History')
    await expect(page.getByText('Cleanup failed:', { exact: false })).toBeVisible()
    await navigate(page, 'Analytics')
    await expect(total(page, 'requests')).toHaveText('1')
    options.cleanupError = undefined
    await navigate(page, 'History')
    await page.getByRole('button', { name: 'Clean again', exact: true }).click()
    await expect(page.getByText('Cleanup failed:', { exact: false })).toHaveCount(0)
    await navigate(page, 'Analytics')
    await expect(total(page, 'cost')).toHaveText('$0.0120')
    await expect(total(page, 'requests')).toHaveText('2')
    await expect(page.getByTestId('note-requests')).toHaveText('1 speech, 1 cleanup')
    await expect(page.getByTestId('note-words')).toHaveText('1 dictation')
    await expect(total(page, 'words')).toHaveText('3')

    // The detail of a request leads to the other request of its dictation.
    await rows(page).first().click()
    await expect(page.getByText('Cleaned text', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: /^Same dictation/ }).click()
    await expect(page.getByText('Raw transcript, before cleanup', { exact: true })).toBeVisible()
    await expect(rows(page).nth(1)).toBeFocused()
  } finally {
    await restoreClipboard(app, clipboard)
    await cleanup(app, directory)
    await server.close()
  }
})

test('10,000 records page, sort and filter in the table, and the cards and the calendar follow', async () => {
  const directory = await temporaryUserData()
  const expected = seedUsage(directory)
  const app = await launch(directory)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Analytics')
    await expect(page.getByRole('heading', { name: 'Words by day', exact: true })).toBeVisible()
    await setRange(page, 'All time')
    await expect(total(page, 'requests')).toHaveText('10,000')
    await expect(total(page, 'words')).toHaveText(expected.totalWords.toLocaleString('en-US'))

    await total(page, 'cost').hover()

    const cost = await page.locator('[data-slot="tooltip-content"]').textContent()

    expect(Number(cost?.replaceAll(/[$,]/g, ''))).toBeCloseTo(expected.totalCost, 6)
    await page.mouse.move(0, 0)

    await expect(page.getByTestId('note-cost')).toHaveText(
      `${expected.knownCosts.toLocaleString('en-US')} of 10,000 recorded`,
    )

    // Every day of 53 weeks is painted, and the days after today are only outlined.
    const cells = page.getByRole('grid', { name: 'Activity of the last 12 months' })
    const weekday = await page.evaluate(() => (new Date().getDay() + 6) % 7)

    await expect(cells.getByRole('gridcell')).toHaveCount(52 * 7 + weekday + 1)

    // The cards pick the chart.
    await page.getByRole('radio', { name: /^Cost/ }).click()
    await expect(page.getByRole('heading', { name: 'Cost by week', exact: true })).toBeVisible()
    await page.keyboard.press('ArrowLeft')
    await expect(page.getByRole('radio', { name: /^Requests/ })).toBeChecked()
    await page.getByRole('button', { name: 'Month', exact: true }).click()
    await expect(page.getByRole('group', { name: /^Requests by month, 1[23] bars/ })).toBeVisible()
    await expect(page.locator('[data-sparkline]')).toHaveCount(4)

    // Pages and rows per page.
    await expect(rows(page)).toHaveCount(10)
    await expect(page.getByTestId('table-range')).toHaveText('1 to 10 of 10,000')
    await page.getByRole('button', { name: 'Last page', exact: true }).click()
    await expect(page.getByTestId('table-range')).toHaveText('9,991 to 10,000 of 10,000')
    await page.getByRole('combobox', { name: 'Rows per page: 10' }).click()
    await page.getByRole('option', { name: '50', exact: true }).click()
    await expect(rows(page)).toHaveCount(50)

    // Sort: the largest first, then the smallest, and unknown values last in both.
    const costs = page.locator('[data-usage-id] td:last-child')

    await page.getByRole('button', { name: 'Cost', exact: true }).click()
    await expect(costs.first()).toHaveText('$0.00180')
    await page.getByRole('button', { name: 'Cost', exact: true }).click()
    await expect(costs.first()).toHaveText('$0.00008')

    // Columns and their order stay after a reload.
    await page.getByRole('button', { name: 'Columns', exact: true }).click()
    await page.getByRole('menuitemcheckbox', { name: 'Text', exact: true }).click()
    await page.getByRole('menuitemcheckbox', { name: 'App', exact: true }).click()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Model', exact: true }).focus()
    await page.keyboard.press('Alt+ArrowLeft')

    const heads = ['Model', 'Time', 'Kind', 'Text', 'Words', 'Audio', 'Latency', 'Cost']

    await expect(page.getByRole('columnheader')).toHaveText(heads)
    await page.reload()
    await expect(page.getByRole('columnheader')).toHaveText(heads)
    await expect(rows(page)).toHaveCount(50)
    await setRange(page, 'All time')
    await expect(total(page, 'requests')).toHaveText('10,000')

    // Filters apply to everything and show as chips.
    const filters = await openFilters(page)

    await filters.getByRole('button', { name: 'Transcription', exact: true }).click()
    await filters.getByRole('button', { name: 'Models, all' }).click()
    await page.getByPlaceholder('Search models').fill('whisper')
    await page.getByRole('option', { name: /Whisper 1/ }).click()
    await expect(filters.getByRole('button', { name: 'Models, 1 chosen' })).toBeVisible()
    await page.keyboard.press('Escape')
    await closeFilters(page)

    const chips = page.getByRole('group', { name: 'Active filters' })

    await expect(chips).toContainText('2,500 of 10,000 requests')
    await expect(total(page, 'requests')).toHaveText('2,500')
    await expect(page.getByTestId('table-range')).toHaveText('1 to 50 of 2,500')
    await chips.getByRole('button', { name: 'Remove Whisper 1' }).click()
    await expect(total(page, 'requests')).toHaveText('5,000')
    await expect(page.getByRole('button', { name: 'Filters, 1 active' })).toBeVisible()
    await chips.getByRole('button', { name: 'Remove Transcription' }).click()
    await expect(chips).toHaveCount(0)

    // A press on an app and on a day narrows the page, and Clear all goes back.
    await page
      .getByRole('list', { name: 'Apps' })
      .getByRole('button', { name: /^Cursor/ })
      .click()

    await expect(chips.getByRole('button', { name: /^Remove/ })).toHaveCount(1)

    const day = String(await cells.locator('[data-level="4"]').first().getAttribute('data-day'))
    const before = new Date(Date.parse(`${day}T12:00Z`) - 86_400_000).toISOString().slice(0, 10)

    expect(await cells.getByRole('gridcell').first().getAttribute('data-day')).not.toBe(day)
    await cells.locator(`[data-day="${day}"]`).click()
    await expect(chips.getByRole('button', { name: /^Remove/ })).toHaveCount(2)

    // The arrows start from the clicked day, not from today.
    await page.keyboard.press('ArrowUp')
    await expect(cells.locator(`[data-day="${before}"]`)).toBeFocused()

    await expect
      .poll(async () => Number(await total(page, 'requests').innerText()))
      .toBeLessThan(30)

    await chips.getByRole('button', { name: 'Clear all' }).click()
    await expect(total(page, 'requests')).toHaveText('10,000')
    await expect(page.getByRole('button', { name: 'Date range, All time' })).toBeVisible()
  } finally {
    await cleanup(app, directory)
  }
})

test('a custom range is typed or picked over two months, and refuses dates that do not work', async () => {
  const directory = await temporaryUserData()

  seedUsage(directory, 2000)

  const app = await launch(directory)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Analytics')
    await page.getByRole('button', { name: /^Date range/ }).click()

    const panel = page.getByRole('dialog', { name: 'Date range' })
    const start = panel.getByLabel('Start', { exact: true })
    const end = panel.getByLabel('End', { exact: true })
    const apply = panel.getByRole('button', { name: 'Apply', exact: true })

    await expect(panel.getByRole('grid')).toHaveCount(2)
    await expect(panel.getByRole('button', { name: 'Last 30 days' })).toBeFocused()
    await expect(panel.getByText('30 days', { exact: true })).toBeVisible()
    await start.fill('soon')
    await expect(start).toHaveAttribute('aria-invalid', 'true')
    await expect(apply).toBeDisabled()

    const [from, to] = await page.evaluate(() => {
      const day = (back: number) => {
        const date = new Date()

        date.setDate(date.getDate() - back)

        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      }

      return [day(40), day(21)]
    })

    if (!from || !to) throw new Error('Dates missing')

    await start.fill(to)
    await end.fill(from)
    await expect(panel.getByText('Ends before it starts')).toBeVisible()
    await expect(apply).toBeDisabled()
    await start.fill(from)
    await end.fill(to)
    await expect(panel.getByText('20 days', { exact: true })).toBeVisible()

    await expect(panel.getByRole('button', { name: 'Custom' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    // No empty cell is painted as a part of the range.
    expect(
      await panel
        .locator('td')
        .evaluateAll(
          (cells) =>
            cells.filter(
              (cell) =>
                !cell.querySelector('button') &&
                getComputedStyle(cell).visibility === 'visible' &&
                getComputedStyle(cell, '::before').opacity !== '0',
            ).length,
        ),
    ).toBe(0)

    await end.press('Enter')
    await expect(panel).toHaveCount(0)
    await expect(page.getByRole('button', { name: `Date range, ` })).toContainText(to)
    await expect(page.getByRole('heading', { name: 'Words by day', exact: true })).toBeVisible()
    await expect(page.getByRole('group', { name: /^Words by day, 20 bars/ })).toBeVisible()

    // The arrow keys read the bars, and Enter opens the day of one.
    await page.getByRole('group', { name: /^Words by day/ }).focus()
    await page.keyboard.press('End')
    await expect(page.locator('[data-slot="chart-tip"]')).toContainText('words')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: `Date range, ${to}` })).toBeVisible()
    await page.getByRole('button', { name: `Remove ${to}`, exact: true }).click()
    await expect(page.getByRole('group', { name: /^Words by day, 20 bars/ })).toBeVisible()
  } finally {
    await cleanup(app, directory)
  }
})
