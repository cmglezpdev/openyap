import assert from 'node:assert/strict'
import { basename } from 'node:path'
import { expect } from '@playwright/test'
import { harness, wait } from './paste-harness.mjs'

// The history row of a dictation into Cursor holds the bundle id and the workspace folder.
let h

try {
  const text = 'Dictated for the history row.'

  h = await harness('cursor', { rawText: text })

  let page

  for (const candidate of h.app.windows())
    if ((await candidate.title()) === 'OpenYap') page = candidate
  const list = () => page.evaluate(() => window.openyapApp.listHistory({ limit: 10 }))

  await h.record()

  await expect
    .poll(async () => (await list()).value.entries[0]?.state, { timeout: 15_000 })
    .toBe('delivered')

  await wait(300)

  const {
    value: { entries: rows },
  } = await list()

  const document = await h.read()

  console.log(`History rows: ${JSON.stringify(rows)}`)
  console.log(`Document read through Accessibility: ${JSON.stringify(document)}`)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].target.bundleId, 'com.todesktop.230313mzl4w4u92')
  assert.equal(rows[0].target.project, basename(h.folder))
  assert.equal(document.text, text)
  assert.equal(await h.clipboard(), h.marker)
  console.log('Clipboard restored: true')

  console.log(
    'PASS: Chromium fake microphone, local fake transcription provider, real helper, real paste',
  )
} catch (error) {
  process.exitCode = 1
  console.error(error.stack ?? String(error))
} finally {
  if (h) await h.close()
}
