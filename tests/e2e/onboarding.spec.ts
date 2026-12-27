import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { z } from 'zod'
import { providerServer } from '@main/providers/test-server'
import { audioAudible, cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { keyMatches, restoreClipboard, saveClipboard } from './provider-helpers'

test('a new user adds an encrypted key, chooses models and keeps their first dictation after reload', async () => {
  const userData = await temporaryUserData()
  const key = 'onboarding-fixture-1234'
  const server = await providerServer('openai-compatible', { acceptedKey: key })
  const app = await launch(userData)
  const clipboard = await saveClipboard(app)
  let closed = false

  try {
    const page = await windowByTitle(app, 'OpenYap')

    expect(await app.evaluate(({ safeStorage }) => safeStorage.isAsyncEncryptionAvailable())).toBe(
      true,
    )

    await expect(page.getByRole('heading', { name: 'Talk, and it types.' })).toBeVisible()
    await page.getByRole('tab', { name: 'Your own key', exact: true }).click()
    await page.getByRole('button', { name: 'Set up OpenYap', exact: true }).click()
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'API key', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'OpenAI-compatible', exact: true }).click()
    await page.getByLabel('Name', { exact: true }).fill('Onboarding key')
    await page.getByLabel('API key', { exact: true }).fill(key)
    await page.getByLabel('Base URL', { exact: true }).fill(server.url)
    await page.getByRole('button', { name: 'Add key', exact: true }).click()

    const checklist = page.getByRole('navigation', { name: 'Setup checklist' })

    await expect(checklist.getByRole('button', { name: 'API key Done' })).toBeVisible()
    await page.getByRole('button', { name: 'Continue', exact: true }).click()

    await page
      .getByRole('radio', { name: 'whisper-1, OpenAI, No price listed', exact: true })
      .click()

    await page.getByRole('tab', { name: 'Cleanup, optional', exact: true }).click()
    await page.getByRole('radio', { name: 'Cleanup, Other, No price listed', exact: true }).click()
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await expect(page.getByLabel('Your first dictation')).toBeVisible()

    const pill = await windowByTitle(app, 'OpenYap Pill')

    const delivered = await pill.evaluateHandle(() => {
      const ids = new Set<string>()

      window.openyap.onSessions((sessions) => {
        for (const session of sessions) if (session.state === 'delivered') ids.add(session.id)
      })

      return ids
    })

    await page.getByRole('button', { name: 'Start / stop dictation', exact: true }).click()
    await audioAudible(pill)
    await page.getByRole('button', { name: 'Start / stop dictation', exact: true }).click()

    for (const path of ['/audio/transcriptions', '/chat/completions'])
      await expect
        .poll(() => server.requests.filter((request) => request.path === path))
        .toHaveLength(1)

    await expect.poll(() => delivered.evaluate((ids) => ids.size)).toBe(1)
    await expect(pill.locator('[data-session-id]')).toHaveCount(0)
    await page.getByRole('button', { name: 'Skip for now', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible()
    await expect(page.getByRole('list', { name: 'Dictations' })).toContainText('Hello OpenYap.')
    await page.reload()
    await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible()
    await expect(page.getByRole('list', { name: 'Dictations' })).toContainText('Hello OpenYap.')

    const encrypted = z
      .record(z.string(), z.object({ sealed: z.string() }))
      .parse(JSON.parse(await readFile(join(userData, 'secrets.json'), 'utf8')))

    expect(Object.keys(encrypted)).toHaveLength(1)
    for (const { sealed } of Object.values(encrypted))
      expect(
        await app.evaluate(
          async ({ safeStorage }, { sealed, key }) => {
            const plain = await safeStorage.decryptStringAsync(Buffer.from(sealed, 'base64'))

            return plain.result.includes(key)
          },
          { sealed, key },
        ),
      ).toBe(true)

    await expect.poll(() => keyMatches(userData, key)).toEqual([])
    await restoreClipboard(app, clipboard)
    await app.close()
    closed = true
    expect(await keyMatches(userData, key)).toEqual([])
  } finally {
    try {
      if (!closed) await restoreClipboard(app, clipboard)
    } finally {
      await cleanup(closed ? undefined : app, userData)
      await server.close()
    }
  }
})
