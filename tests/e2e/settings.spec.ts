import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { providerServer } from '@main/providers/test-server'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { configureCompatible } from './provider-helpers'

test('an unbound legacy key is not offered and can be replaced while Save and Clear succeed', async () => {
  const userData = await temporaryUserData()
  const ref = crypto.randomUUID()

  await writeFile(
    join(userData, 'secrets.json'),
    JSON.stringify({ [ref]: Buffer.from('unreadable').toString('base64') }),
  )

  const server = await providerServer('openai-compatible')
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')
    const card = page.locator('[data-slot="card"][aria-label="Transcription"]')

    await expect(card.getByLabel('Stored key', { exact: true }).locator('option')).toHaveCount(1)

    await expect(
      card.getByLabel('Stored key', { exact: true }).locator(`option[value="${ref}"]`),
    ).toHaveCount(0)

    await configureCompatible(page, server.url, 'replacement-fixture-1234', ['Transcription'])
    await card.getByRole('button', { name: 'Clear', exact: true }).click()
    await expect(card.getByRole('status')).toHaveText('Cleared')
  } finally {
    await cleanup(app, userData)
    await server.close()
  }
})

test('source edits clear the key selection and incomplete base URLs show an inline explanation', async () => {
  const userData = await temporaryUserData()
  const server = await providerServer('openai-compatible')
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await configureCompatible(page, server.url, 'source-fixture-key-1234', ['Transcription'])

    const card = page.locator('[data-slot="card"][aria-label="Transcription"]')
    const stored = card.getByLabel('Stored key', { exact: true })
    const base = card.getByLabel('Base URL', { exact: true })

    await base.fill('localhost:11434/v1')
    await expect(stored).toHaveValue('')
    await expect(base).toHaveAttribute('aria-invalid', 'true')
    await expect(card.getByRole('status')).toContainText('Enter a full URL starting with https://')
    await expect(card.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
    await expect(stored.locator('option')).toHaveCount(1)
    await expect(card.getByRole('button', { name: 'Add key', exact: true })).toBeDisabled()
    await base.fill(server.url)
    await expect(stored).toHaveValue('')
    await expect(base).toHaveAttribute('aria-invalid', 'false')
    await stored.selectOption({ label: '••••1234' })
    await card.getByLabel('Provider', { exact: true }).selectOption('gateway')
    await expect(stored).toHaveValue('')
    await expect(card.getByRole('button', { name: 'Load models', exact: true })).toBeDisabled()
  } finally {
    await cleanup(app, userData)
    await server.close()
  }
})
