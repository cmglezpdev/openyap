import { captureEvidence } from './evidence'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { ElectronApplication } from '@playwright/test'
import { openDatabase } from '@main/storage/database'
import { createHistory } from '@main/storage/history'
import { sessionId } from '@shared/session'
import { providerServer } from '@main/providers/test-server'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { configureCompatible, restoreClipboard, saveClipboard } from './provider-helpers'
import { dictate, navigate } from './p8-helpers'

// The test platform pastes by writing the clipboard, so an empty list means nothing was pasted.
async function watchPastes(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ clipboard }) => {
    const write = clipboard.writeText.bind(clipboard)

    Reflect.set(globalThis, 'clipboardWrites', [])

    clipboard.writeText = (text) => {
      Reflect.get(globalThis, 'clipboardWrites').push(text)

      return write(text)
    }
  })
}

const clipboardWrites = (app: ElectronApplication): Promise<string[]> =>
  app.evaluate(() => Reflect.get(globalThis, 'clipboardWrites'))

for (const restart of [false, true])
  test(`Retry makes the text of a failed transcription without pasting it${restart ? ' after restart' : ''}`, async () => {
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
      await expect(row.getByRole('alert')).toHaveCount(0)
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
      await watchPastes(app)
      await row.getByRole('button', { name: 'Retry', exact: true }).click()
      await expect(row.getByRole('status')).toHaveText('Ready to copy')
      await expect(row).toHaveCount(1)
      await expect(row).toContainText('Hello OpenYap.')
      await expect(row).not.toContainText('test.clipboard')
      await expect(row.getByRole('button', { name: 'Retry', exact: true })).toHaveCount(0)
      if (!restart) await captureEvidence(page, 'p8-history-recovered.png')

      await expect.poll(() => readdir(join(userData, 'recordings'))).toHaveLength(1)

      expect(
        server.requests.filter((request) => request.path.endsWith('/audio/transcriptions')),
      ).toHaveLength(2)

      expect(await clipboardWrites(app)).toEqual([])
      await row.getByRole('button', { name: 'Copy', exact: true }).click()
      await expect(row.getByRole('status')).toHaveText('Copied')

      await expect
        .poll(() => app.evaluate(({ clipboard }) => clipboard.readText()))
        .toBe('Hello OpenYap.')

      expect(await clipboardWrites(app)).toEqual(['Hello OpenYap.'])
    } finally {
      await restoreClipboard(app, clipboard)
      await cleanup(app, userData)
      await server.close()
    }
  })

for (const action of ['Clean again', 'Transcribe again'])
  test(`cleanup failure delivers raw text and ${action} updates history without a delivery`, async () => {
    const userData = await temporaryUserData()

    const options = {
      cleanupError: 'Cleanup unavailable' as string | undefined,
      rawText: 'raw original',
      finalText: 'Clean replacement.',
    }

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
      await expect(row).toContainText('Cleanup failed: HTTP 400: Cleanup unavailable')

      await expect
        .poll(() => app.evaluate(({ clipboard }) => clipboard.readText()))
        .toBe('OpenYap E2E clipboard sentinel')

      // Observe outside effects after the original paste has restored the clipboard.
      await watchPastes(app)

      await pill.evaluate(() => {
        const ids = new Set<string>()

        Reflect.set(window, 'redoSessions', ids)

        window.openyap.onSessions((sessions) => {
          for (const session of sessions) ids.add(session.id)
        })
      })

      options.cleanupError = undefined
      options.rawText = 'retranscribed text'
      await row.getByRole('button', { name: action, exact: true }).click()
      await expect(row).toContainText('Clean replacement.')
      await expect(row.getByText('Cleanup failed:', { exact: false })).toHaveCount(0)
      await expect(row.getByRole('status')).toHaveText('Delivered')
      await expect(row).toHaveCount(1)
      expect(await clipboardWrites(app)).toEqual([])
      expect(await pill.evaluate(() => [...Reflect.get(window, 'redoSessions')])).toEqual([])
      await expect.poll(() => readdir(join(userData, 'recordings'))).toHaveLength(1)

      expect(
        server.requests.filter((request) => request.path.endsWith('/audio/transcriptions')),
      ).toHaveLength(action === 'Transcribe again' ? 2 : 1)

      await row.getByRole('button', { name: 'Copy', exact: true }).click()
      await expect(row.getByRole('status')).toHaveText('Copied')

      await expect
        .poll(() => app.evaluate(({ clipboard }) => clipboard.readText()))
        .toBe('Clean replacement.')
    } finally {
      await restoreClipboard(app, clipboard)
      await cleanup(app, userData)
      await server.close()
    }
  })

test('a failed Transcribe again shows its reason and keeps the cleanup failure', async () => {
  const userData = await temporaryUserData()

  const options = {
    cleanupError: 'Cleanup unavailable',
    transcriptionError: undefined as string | undefined,
  }

  const server = await providerServer('openai-compatible', options)
  const app = await launch(userData)
  const clipboard = await saveClipboard(app)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await configureCompatible(page, server.url, 'redo-failure-1234')
    await navigate(page, 'History')
    await dictate(await windowByTitle(app, 'OpenYap Pill'))

    const row = page.locator('[data-history-id]')

    await expect(row).toContainText('Cleanup failed: HTTP 400: Cleanup unavailable')
    options.transcriptionError = 'Transcription unavailable'
    await row.getByRole('button', { name: 'Transcribe again', exact: true }).click()
    await expect(row.getByRole('alert')).toContainText('Transcription unavailable')
    await expect(row).toContainText('Cleanup failed: HTTP 400: Cleanup unavailable')
    await expect(row.getByRole('button', { name: 'Transcribe again', exact: true })).toBeEnabled()
  } finally {
    await restoreClipboard(app, clipboard)
    await cleanup(app, userData)
    await server.close()
  }
})

test('the text of a failed delivery can be copied, and History offers no paste', async () => {
  const userData = await temporaryUserData()
  const { db } = openDatabase(userData)

  createHistory(db).record({
    id: sessionId.parse(crypto.randomUUID()),
    seq: 1,
    startedAt: 1000,
    state: 'failed',
    step: 'delivering',
    error: 'Paste failed',
    audioPath: 'removed.webm',
    rawText: 'paid raw',
    finalText: 'Paid text.',
    cleanupError: null,
  })

  db.close()

  const app = await launch(userData)
  const clipboard = await saveClipboard(app)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'History')

    const row = page.locator('[data-history-id]')

    await expect(row).toContainText('Paste failed')
    await expect(row.getByRole('button')).toHaveText(['Copy'])
    await row.getByRole('button', { name: 'Copy', exact: true }).click()
    await expect(row.getByRole('status')).toHaveText('Copied')

    await expect
      .poll(() => app.evaluate(({ clipboard }) => clipboard.readText()))
      .toBe('Paid text.')
  } finally {
    await restoreClipboard(app, clipboard)
    await cleanup(app, userData)
  }
})

test('exactly one page of dictations offers no Show more', async () => {
  const userData = await temporaryUserData()
  const { db } = openDatabase(userData)
  const history = createHistory(db)

  for (let index = 0; index < 50; index++)
    history.record({
      id: sessionId.parse(crypto.randomUUID()),
      seq: index,
      startedAt: index,
      state: 'failed',
      step: 'transcribing',
      audioPath: 'kept.webm',
      error: 'offline',
    })
  db.close()

  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'History')
    await expect(page.locator('[data-history-id]')).toHaveCount(50)
    await expect(page.getByRole('button', { name: 'Show more', exact: true })).toHaveCount(0)
  } finally {
    await cleanup(app, userData)
  }
})

test('History says when its file could not be opened and new dictations will not survive a quit', async () => {
  const userData = await temporaryUserData()
  const { db } = openDatabase(userData)

  db.exec('PRAGMA user_version = 99')
  db.close()

  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'History')

    await expect(page.getByRole('alert')).toContainText(
      'new dictations stay here only until you quit. A newer version of OpenYap wrote the history file',
    )
  } finally {
    await cleanup(app, userData)
  }
})

test('history paginates newest first, expands text and preserves focus and scroll during live refresh', async () => {
  const userData = await temporaryUserData()
  const { db } = openDatabase(userData)
  const history = createHistory(db)

  for (let index = 0; index < 51; index++)
    history.record({
      id: sessionId.parse(crypto.randomUUID()),
      seq: index,
      startedAt: 1000 + index,
      state: 'delivered',
      audioPath: 'removed.webm',
      rawText: `Dictation ${index}`,
      finalText: `Dictation ${index} ${'long text '.repeat(80)}`,
      cleanupError: null,
      target: {
        bundleId: 'com.example.editor',
        appName: 'Example Editor',
        project: 'OpenYap',
        windowTitle: 'OpenYap - Example Editor',
      },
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

    await expect(
      rows.first().getByRole('button', { name: 'Show less', exact: true }),
    ).toHaveAttribute('aria-expanded', 'true')

    await page.getByRole('button', { name: 'Show more', exact: true }).click()
    await expect(rows).toHaveCount(51)
    await expect(page.getByRole('button', { name: 'Show more', exact: true })).toHaveCount(0)

    const copy = rows.last().getByRole('button', { name: 'Copy', exact: true })

    await copy.scrollIntoViewIfNeeded()
    await copy.focus()

    const before = await copy.boundingBox()
    const { db: changed } = openDatabase(userData)

    changed
      .prepare(
        "UPDATE history SET final_text = 'Updated after refresh ' || final_text WHERE started_at = 1000",
      )
      .run()

    changed.close()

    await app.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows().find((window) => window.getTitle() === 'OpenYap')

      for (let index = 0; index < 20; index++)
        window?.webContents.send('openyap:app:historyChanged', undefined)
    })

    await expect(rows.last()).toContainText('Updated after refresh')
    await expect(copy).toBeFocused()
    await expect.poll(async () => (await copy.boundingBox())?.y).toBe(before?.y)
    await expect(rows).toHaveCount(51)
    await navigate(page, 'Settings')

    await page
      .getByLabel('Projects', { exact: true })
      .getByRole('button', { name: 'Add rule', exact: true })
      .click()

    await page.getByLabel('Bundle ID').click()

    await expect(page.locator('#project-apps option')).toHaveAttribute(
      'value',
      'com.example.editor',
    )
  } finally {
    await cleanup(app, userData)
  }
})
