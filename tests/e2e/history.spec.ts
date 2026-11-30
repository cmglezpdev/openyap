import { captureEvidence } from './evidence'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { openDatabase } from '../../src/main/storage/database'
import { createHistory } from '../../src/main/storage/history'
import { sessionId } from '../../src/shared/session'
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
    await expect(row.getByRole('alert')).toContainText('Transcription unavailable')
    if (!restart) await captureEvidence(page, 'p8-history-failed.png')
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
    await expect(row).toContainText('Clipboard test')
    await expect(row).toContainText('test.clipboard')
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
    await expect(row.getByRole('alert')).toContainText('Cleanup unavailable')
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

test('history paginates newest first, expands text and preserves focus and scroll during live refresh', async () => {
  const userData = await temporaryUserData()
  const db = openDatabase(userData)
  const history = createHistory(db)
  for (let index = 0; index < 51; index++) history.record({
    id: sessionId.parse(crypto.randomUUID()), seq: index, startedAt: 1000 + index, state: 'delivered', audioPath: 'removed.webm',
    rawText: `Dictation ${index}`, finalText: `Dictation ${index} ${'long text '.repeat(80)}`, cleanupError: null,
    target: { bundleId: 'com.example.editor', appName: 'Example Editor', project: 'OpenYap', windowTitle: 'OpenYap - Example Editor' },
  })
  db.close()
  const app = await launch(userData)
  try {
    const page = await windowByTitle(app, 'OpenYap')
    await navigate(page, 'History')
    const rows = page.locator('[data-history-id]')
    await expect(rows).toHaveCount(50)
    await expect(rows.first()).toContainText('Dictation 50')
    await expect(rows.first()).toContainText('Example Editor · OpenYap')
    await captureEvidence(page, 'p8-history.png')
    await rows.first().getByRole('button', { name: 'Expand text', exact: true }).click()
    await expect(rows.first().getByRole('button', { name: 'Show less', exact: true })).toHaveAttribute('aria-expanded', 'true')
    await page.getByRole('button', { name: 'Show more', exact: true }).click()
    await expect(rows).toHaveCount(51)
    const copy = rows.last().getByRole('button', { name: 'Copy', exact: true })
    await copy.scrollIntoViewIfNeeded()
    await copy.focus()
    const before = await copy.boundingBox()
    const changed = openDatabase(userData)
    changed.prepare("UPDATE history SET final_text = 'Updated after refresh ' || final_text WHERE started_at = 1000").run()
    changed.close()
    await app.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows().find(window => window.getTitle() === 'OpenYap')
      for (let index = 0; index < 20; index++) window?.webContents.send('openyap:app:historyChanged', undefined)
    })
    await expect(rows.last()).toContainText('Updated after refresh')
    await expect(copy).toBeFocused()
    await expect.poll(async () => (await copy.boundingBox())?.y).toBe(before?.y)
    await expect(rows).toHaveCount(51)
    await navigate(page, 'Settings')
    await page.getByLabel('Projects', { exact: true }).getByRole('button', { name: 'Add rule', exact: true }).click()
    await page.getByLabel('Bundle ID').click()
    await expect(page.locator('#project-apps option')).toHaveAttribute('value', 'com.example.editor')
  } finally { await cleanup(app, userData) }
})
