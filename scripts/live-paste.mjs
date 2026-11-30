import assert from 'node:assert/strict'
import { basename } from 'node:path'
import { harness } from './paste-harness.mjs'

const kind = process.argv[2] ?? 'textedit'

if (!['textedit', 'cursor'].includes(kind)) throw new Error('Expected textedit or cursor')

let h

try {
  const texts = ['First spoken sentence.\n', 'Second spoken sentence.\n']

  h = await harness(kind, {
    transcriptions: [
      { text: texts[0], delayMs: 2500 },
      { text: texts[1], delayMs: 0 },
    ],
  })

  await h.record()
  await h.record()

  const sessions = await h.delivered(2)

  assert.deepEqual(
    h.server.completedTranscriptions,
    [2, 1],
    'Provider must answer the second recording first',
  )

  const document = await h.read()

  if (kind === 'cursor' && document.text !== texts.join(''))
    console.log(`AX tree: ${JSON.stringify(await h.ax('tree', h.target.bundleId, h.target.pid))}`)

  assert.equal(document.text, texts.join(''))
  assert.equal(await h.clipboard(), h.marker)

  const bundleId = kind === 'cursor' ? 'com.todesktop.230313mzl4w4u92' : 'com.apple.TextEdit'

  for (const session of sessions) {
    assert.equal(session.target.bundleId, bundleId)
    if (kind === 'cursor') assert.equal(session.target.project, basename(h.folder))
  }

  console.log(`Provider completion order: ${h.server.completedTranscriptions.join(', ')}`)
  console.log(`Document read through Accessibility: ${JSON.stringify(document)}`)
  console.log(`Delivered sessions: ${JSON.stringify(sessions)}`)
  console.log(`Clipboard restored: ${(await h.clipboard()) === h.marker}`)

  console.log(
    'PASS: two MediaRecorder captures using the Chromium fake microphone, local fake transcription provider, real helper, spoken-order paste',
  )
} catch (error) {
  process.exitCode = 1
  console.error(error.stack ?? String(error))
} finally {
  if (h) await h.close()
}
