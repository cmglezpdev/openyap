import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { providerServer } from '../../src/main/providers/test-server'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { configureCompatible, restoreClipboard, saveClipboard } from './provider-helpers'
import { dictate, navigate } from './p8-helpers'

for (const restart of [false, true]) test(`failed transcription retries once from History${restart ? ' after restart' : ''}`, async () => {
  const userData = await temporaryUserData()
  const options = { transcriptionError: 'Transcription unavailable' as string | undefined }
  const server = await providerServer('openai-compatible', options)
  let app = await launch(userData)
  const clipboard = await saveClipboard(app)
  try {
    let page = await windowByTitle(app, 'OpenYap')
    await configureCompatible(page, server.url, 'history-fixture-1234')
    await navigate(page, 'History')
    await expect(page.getByText('No dictations yet.', { exact: false })).toBeVisible()
    await dictate(await windowByTitle(app, 'OpenYap Pill'))
    let row = page.locator('[data-history-id]')
    await expect(row.getByRole('status')).toHaveText('Failed')
    await expect(row).toContainText('Transcription unavailable')
    expect(await readdir(join(userData, 'recordings'))).toHaveLength(1)
    if (restart) {
      await app.close()
      app = await launch(userData)
      page = await windowByTitle(app, 'OpenYap')
      await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible()
      row = page.locator('[data-history-id]')
    }
    options.transcriptionError = undefined
    await row.getByRole('button', { name: 'Retry', exact: true }).click()
    await expect(row.getByRole('status')).toHaveText('Delivered')
    await expect(row).toHaveCount(1)
    await expect(row).toContainText('Hello OpenYap.')
    await expect(row).toContainText('Clipboard-only')
    await expect(row).toContainText('openyap.clipboard-only')
    await expect.poll(() => readdir(join(userData, 'recordings'))).toEqual([])
    expect(server.requests.filter(request => request.path.endsWith('/audio/transcriptions'))).toHaveLength(2)
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('OpenYap E2E clipboard sentinel')
  } finally { await restoreClipboard(app, clipboard); await cleanup(app, userData); await server.close() }
})

for (const action of ['Clean again', 'Transcribe again']) test(`cleanup failure delivers raw text and ${action} updates history without a delivery`, async () => {
  const userData = await temporaryUserData()
  const options = { cleanupError: 'Cleanup unavailable' as string | undefined, rawText: 'raw original', finalText: 'Clean replacement.' }
  const server = await providerServer('openai-compatible', options)
  const app = await launch(userData)
  const clipboard = await saveClipboard(app)
  try {
    const page = await windowByTitle(app, 'OpenYap')
    await configureCompatible(page, server.url, 'redo-fixture-1234')
    await navigate(page, 'History')
    const pill = await windowByTitle(app, 'OpenYap Pill')
    await dictate(pill)
    const row = page.locator('[data-history-id]')
    await expect(row.getByRole('status')).toHaveText('Delivered')
    await expect(row).toContainText('raw original')
    await expect(row).toContainText('Cleanup unavailable')
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('OpenYap E2E clipboard sentinel')
    // Observe outside effects after the original paste has restored the clipboard.
    await app.evaluate(({ clipboard }) => {
      const write = clipboard.writeText.bind(clipboard)
      Reflect.set(globalThis, 'redoWrites', [])
      clipboard.writeText = text => { Reflect.get(globalThis, 'redoWrites').push(text); return write(text) }
    })
    await pill.evaluate(() => {
      const ids = new Set<string>()
      Reflect.set(window, 'redoSessions', ids)
      window.openyap.onSessions(sessions => { for (const session of sessions) ids.add(session.id) })
    })
    options.cleanupError = undefined
    options.rawText = 'retranscribed text'
    await row.getByRole('button', { name: action, exact: true }).click()
    await expect(row).toContainText('Clean replacement.')
    await expect(row.getByText('Cleanup failed:', { exact: false })).toHaveCount(0)
    await expect(row.getByRole('status')).toHaveText('Delivered')
    await expect(row).toHaveCount(1)
    expect(await app.evaluate(() => Reflect.get(globalThis, 'redoWrites'))).toEqual([])
    expect(await pill.evaluate(() => [...Reflect.get(window, 'redoSessions')])).toEqual([])
    await expect.poll(() => readdir(join(userData, 'recordings'))).toEqual([])
    expect(server.requests.filter(request => request.path.endsWith('/audio/transcriptions'))).toHaveLength(action === 'Transcribe again' ? 2 : 1)
    await row.getByRole('button', { name: 'Copy', exact: true }).click()
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('Clean replacement.')
  } finally { await restoreClipboard(app, clipboard); await cleanup(app, userData); await server.close() }
})
