import assert from 'node:assert/strict'
import { basename } from 'node:path'
import { expect } from '@playwright/test'
import { harness, wait } from './paste-harness.mjs'

// cursor: the history row of a dictation into Cursor holds the bundle id and the workspace folder.
// textedit: Retry is clicked while OpenYap has focus, and the text lands in TextEdit.
// textedit-closed: the same, but the window is closed while the retry transcribes. textedit-fullscreen: closed from full screen.
const mode = process.argv[2]
if (!['textedit', 'textedit-closed', 'textedit-fullscreen', 'cursor'].includes(mode)) throw new Error('Expected textedit, textedit-closed, textedit-fullscreen or cursor')
const kind = mode.split('-')[0]
const closes = mode !== kind
const bundleId = kind === 'cursor' ? 'com.todesktop.230313mzl4w4u92' : 'com.apple.TextEdit'
let h
try {
  const text = 'Dictated for the history row.'
  const options = { rawText: text, transcriptionError: kind === 'textedit' ? 'Transcription unavailable' : undefined }
  h = await harness(kind, options)
  let page
  for (const candidate of h.app.windows()) if (await candidate.title() === 'OpenYap') page = candidate
  const list = () => page.evaluate(() => window.openyapApp.listHistory({ limit: 10 }))
  const state = () => h.app.evaluate(({ BrowserWindow }) => Object.fromEntries(BrowserWindow.getAllWindows().map(window => [window.getTitle(), { visible: window.isVisible(), focused: window.isFocused() }])))
  await h.record()
  if (kind === 'textedit') {
    await expect.poll(async () => (await list()).value.entries[0]?.state).toBe('failed')
    assert.equal((await h.read()).text, '')
    options.transcriptionError = undefined
    if (closes) options.delay = 4000
    await h.app.evaluate(({ app, BrowserWindow }) => {
      app.show()
      app.focus({ steal: true })
      const window = BrowserWindow.getAllWindows().find(window => window.getTitle() === 'OpenYap')
      window.show()
      window.focus()
    })
    await expect.poll(async () => (await state()).OpenYap.focused).toBe(true)
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'History', exact: true }).click()
    console.log(`Before Retry: ${JSON.stringify(await state())}`)
    await page.getByRole('button', { name: 'Retry', exact: true }).click()
    if (mode === 'textedit-fullscreen') {
      await h.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(window => window.getTitle() === 'OpenYap').setFullScreen(true))
      await expect.poll(() => h.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some(window => window.isFullScreen()))).toBe(true)
      console.log('Entered full screen')
      await wait(800)
    }
    if (closes) {
      await h.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find(window => window.getTitle() === 'OpenYap').close() })
      await expect.poll(async () => (await state()).OpenYap.visible).toBe(false)
      console.log(`Window closed, OpenYap still active: ${await h.app.evaluate(({ app }) => app.isActive())}, full screen: ${await h.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some(window => window.isFullScreen()))}, row: ${(await list()).value.entries[0].state}`)
    }
  }
  await expect.poll(async () => (await list()).value.entries[0]?.state, { timeout: 15_000 }).toBe('delivered')
  await wait(300)
  const { value: { entries: rows } } = await list()
  const document = await h.read()
  console.log(`History rows: ${JSON.stringify(rows)}`)
  console.log(`Document read through Accessibility: ${JSON.stringify(document)}`)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].target.bundleId, bundleId)
  assert.equal(document.text, text)
  if (kind === 'cursor') assert.equal(rows[0].target.project, basename(h.folder))
  else {
    const after = await state()
    console.log(`After Retry: ${JSON.stringify(after)}`)
    assert.deepEqual(after.OpenYap, { visible: !closes, focused: false })
    assert.equal(after['OpenYap Pill'].visible, true)
  }
  assert.equal(await h.clipboard(), h.marker)
  console.log('Clipboard restored: true')
  console.log('PASS: Chromium fake microphone, local fake transcription provider, real helper, real paste')
} catch (error) {
  process.exitCode = 1
  console.error(error.stack ?? String(error))
} finally { if (h) await h.close() }
