import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { providerServer } from '@main/providers/test-server'
import { audioAudible, cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { configureCompatible } from './provider-helpers'

test('a failed transcription survives a restart and Retry recovers its text from saved audio', async () => {
  const userData = await temporaryUserData()

  const options: { transcriptionError: string | undefined } = {
    transcriptionError: 'Transcription unavailable',
  }

  const server = await providerServer('openai-compatible', options)
  let app = await launch(userData)

  try {
    let page = await windowByTitle(app, 'OpenYap')

    await configureCompatible(page, server.url, 'history-fixture-1234')
    await expect(page.getByText('No dictations yet.', { exact: false })).toBeVisible()

    const pill = await windowByTitle(app, 'OpenYap Pill')

    await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
    await audioAudible(pill)
    await pill.getByRole('button', { name: 'Confirm recording', exact: true }).click()

    let row = page.locator('[data-history-id]')

    await expect(row.getByRole('status')).toHaveText('Failed')
    await expect(row).toContainText('Transcription unavailable')
    expect(await readdir(join(userData, 'recordings'))).toHaveLength(1)
    await app.close()
    app = await launch(userData)
    page = await windowByTitle(app, 'OpenYap')
    await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible()
    row = page.locator('[data-history-id]')
    await expect(row.getByRole('status')).toHaveText('Failed')
    await expect(row).toContainText('Transcription unavailable')

    options.transcriptionError = undefined
    await row.getByRole('button', { name: 'Retry', exact: true }).click()
    await expect(row.getByRole('status')).toHaveText('Ready to copy')
    await expect(row).toHaveCount(1)
    await expect(row).toContainText('Hello OpenYap.')
    await expect(row.getByRole('button', { name: 'Retry', exact: true })).toHaveCount(0)
    await expect.poll(() => readdir(join(userData, 'recordings'))).toHaveLength(1)

    expect(
      server.requests.filter((request) => request.path === '/audio/transcriptions'),
    ).toHaveLength(2)
  } finally {
    await cleanup(app, userData)
    await server.close()
  }
})
