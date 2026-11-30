import assert from 'node:assert/strict'
import { basename } from 'node:path'
import { expect } from '@playwright/test'
import { harness, wait } from './paste-harness.mjs'

// cursor: the history row of a dictation into Cursor holds the bundle id and the workspace folder.
// textedit: Retry is clicked while OpenYap has focus, and the text lands in TextEdit.
const kind = process.argv[2]
if (!['textedit', 'cursor'].includes(kind)) throw new Error('Expected textedit or cursor')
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
    await expect.poll(async () => (await list()).value[0]?.state).toBe('failed')
    assert.equal((await h.read()).text, '')
    options.transcriptionError = undefined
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
  }
  await expect.poll(async () => (await list()).value[0]?.state, { timeout: 15_000 }).toBe('delivered')
  await wait(300)
  const { value: rows } = await list()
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
    assert.deepEqual(after.OpenYap, { visible: true, focused: false })
    assert.equal(after['OpenYap Pill'].visible, true)
  }
  assert.equal(await h.clipboard(), h.marker)
  console.log('Clipboard restored: true')
  console.log('PASS: Chromium fake microphone, local fake transcription provider, real helper, real paste')
} catch (error) {
  process.exitCode = 1
  console.error(error.stack ?? String(error))
} finally { if (h) await h.close() }
