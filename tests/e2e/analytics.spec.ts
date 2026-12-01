import { expect, test } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import { providerServer } from '@main/providers/test-server'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { saveClipboard, restoreClipboard } from './provider-helpers'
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
  for (const role of cleanup ? ['Transcription', 'Cleanup'] : ['Transcription']) {
    const card = page.getByLabel(role, { exact: true })

    await card.getByLabel('Provider', { exact: true }).selectOption('gateway')
    if (role === 'Transcription') {
      await card.getByLabel('New API key', { exact: true }).fill('analytics-gateway-fixture-1234')
      await card.getByRole('button', { name: 'Add key', exact: true }).click()
      await expect(card.getByLabel('New API key', { exact: true })).toHaveValue('')
    } else await card.getByLabel('Stored key', { exact: true }).selectOption({ label: '••••1234' })

    await card.getByRole('button', { name: 'Load models', exact: true }).click()
    await expect(card.locator('datalist option')).toHaveCount(2)

    await card
      .getByLabel('Model', { exact: true })
      .fill(role === 'Transcription' ? 'openai/whisper-1' : 'openai/gpt-4o-mini')

    await card.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(card.getByRole('status')).toHaveText('Saved')
  }
}

async function expectAudioUsage(page: Page, count: number): Promise<void> {
  const audio = page
    .getByLabel('Usage summary')
    .locator('[data-slot="card"]')
    .filter({ has: page.getByText('Audio minutes', { exact: true }) })

  await expect(audio.locator('p').first()).toHaveText(/^\d+(?:[.,]\d+)?$/)
  await expect(audio).toContainText(`${count} of ${count} transcriptions with duration`)
  await expect(page.getByTestId('words-per-minute')).toHaveText(/^[\d,.]+$/)

  await expect(
    page.getByText(`${count} of ${count} transcriptions with words and duration`),
  ).toBeVisible()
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

    const pill = await windowByTitle(app, 'OpenYap Pill')

    await dictate(pill)
    await expect(page.getByTestId('total-cost')).toHaveText('$0.010000')
    await expectAudioUsage(page, 1)
    options.transcriptionCost = 0.02
    await dictate(pill)
    await expect(page.getByTestId('total-cost')).toHaveText('$0.030000')
    await expectAudioUsage(page, 2)

    await expect(page.getByTestId('cost-coverage')).toHaveText(
      '2 of 2 requests with cost · 0 without cost',
    )

    options.transcriptionCost = null
    await dictate(pill)

    await expect(page.getByTestId('cost-coverage')).toHaveText(
      '2 of 3 requests with cost · 1 without cost',
    )

    await expect(page.getByTestId('total-cost')).toHaveText('$0.030000')
    await expect(page.getByTestId('total-words')).toHaveText('9')
    await expectAudioUsage(page, 3)
    await expect(page.locator('[data-usage-id]')).toHaveCount(3)

    expect(
      server.requests.filter((request) => request.path.endsWith('/transcription-model')),
    ).toHaveLength(3)

    await page.getByText('Advanced filters', { exact: true }).click()
    await page.getByLabel('Cost, USD: condition', { exact: true }).selectOption('gt')
    await page.getByLabel('Cost, USD: value', { exact: true }).fill('0.015')
    await expect(page.getByTestId('total-requests')).toHaveText('1')
    await expect(page.getByTestId('total-cost')).toHaveText('$0.020000')
    await expect(page.locator('[data-usage-id]')).toHaveCount(1)
    await page.getByRole('button', { name: /^View request \d+$/ }).click()
    await expect(page.getByTestId('request-text')).toHaveText('one two three')
    await page.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(page.getByTestId('request-text')).toHaveCount(0)
    await page.getByRole('button', { name: 'Reset filters', exact: true }).click()
    await expect(page.getByTestId('total-requests')).toHaveText('3')
    await page.getByLabel('Cost availability', { exact: true }).selectOption('unknown')
    await expect(page.getByTestId('total-cost')).toHaveText('Unknown')
    await expect(page.locator('[data-usage-id]')).toHaveCount(1)
    await restoreClipboard(app, clipboard)
    await app.close()
    app = await launch(directory)
    page = await windowByTitle(app, 'OpenYap')
    await navigate(page, 'Analytics')
    await expect(page.getByTestId('total-cost')).toHaveText('$0.030000')
    await expect(page.getByTestId('cost-coverage')).toContainText('1 without cost')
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
    await expect(page.getByTestId('total-requests')).toHaveText('1')
    options.cleanupError = undefined
    await navigate(page, 'History')
    await page.getByRole('button', { name: 'Clean again', exact: true }).click()
    await expect(page.getByText('Cleanup failed:', { exact: false })).toHaveCount(0)
    await navigate(page, 'Analytics')
    await expect(page.getByTestId('total-cost')).toHaveText('$0.012000')
    await expect(page.getByTestId('total-requests')).toHaveText('2')
    await expect(page.getByTestId('total-words')).toHaveText('3')
  } finally {
    await restoreClipboard(app, clipboard)
    await cleanup(app, directory)
    await server.close()
  }
})

test('10,000 records load 50 table rows, filters apply to all records, and Show more adds 50', async () => {
  const directory = await temporaryUserData()

  const expected = seedUsage(directory)

  const app = await launch(directory)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Analytics')
    await expect(page.getByTestId('total-requests')).toHaveText('10,000')
    await expect(page.getByTestId('total-cost')).toHaveText(`$${expected.totalCost.toFixed(6)}`)
    await expect(page.locator('[data-usage-id]')).toHaveCount(50)
    await page.getByRole('button', { name: 'Show more', exact: true }).click()
    await expect(page.locator('[data-usage-id]')).toHaveCount(100)
    await page.getByLabel('Kind', { exact: true }).selectOption('transcription')
    await expect(page.getByTestId('total-requests')).toHaveText('5,000')
    await expect(page.locator('[data-usage-id]')).toHaveCount(50)
    await expect(page.getByRole('heading', { name: 'Analytics', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Reset filters', exact: true }).click()
    await expect(page.getByTestId('total-requests')).toHaveText('10,000')
    await expect(page.locator('[data-sparkline]')).not.toHaveCount(0)
    await page.getByLabel('Group by', { exact: true }).selectOption('month')
    await expect(page.getByLabel('Requests by month', { exact: true })).toBeVisible()
    await page.getByLabel('Compare by', { exact: true }).selectOption('kind')
    await expect(page.getByText('Kind comparison', { exact: true })).toBeVisible()
    await page.getByLabel('Search text', { exact: true }).fill(expected.marker.term.toUpperCase())
    await expect(page.getByTestId('total-requests')).toHaveText(String(expected.marker.rows))
    await expect(page.locator('[data-usage-id]')).toHaveCount(expected.marker.rows)

    const view = page.getByRole('button', { name: /^View request \d+$/ }).first()

    await view.click()
    await expect(page.getByTestId('request-text')).toHaveText(new RegExp(expected.marker.term, 'i'))
    await page.getByRole('button', { name: 'Close', exact: true }).click()
    await page.getByRole('button', { name: 'Reset filters', exact: true }).click()
    await expect(page.getByTestId('total-requests')).toHaveText('10,000')
    await page.getByLabel('Date range', { exact: true }).selectOption('today')

    const total = await page.getByTestId('total-requests').innerText()

    expect(Number(total.replaceAll(',', ''))).toBeLessThan(10000)
  } finally {
    await cleanup(app, directory)
  }
})
