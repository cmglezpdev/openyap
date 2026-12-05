import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { expect } from '@playwright/test'
import { harness } from './paste-harness.mjs'

const exec = promisify(execFile)

const evidence = resolve(
  'verify-artifacts',
  `paste-last-live-${new Date().toISOString().replaceAll(':', '-')}`,
)

await mkdir(evidence, { recursive: true })

let h
let destination
let held = false

try {
  const text = 'Paste last reaches the newly focused document.\n'

  h = await harness('textedit', { transcriptions: [{ text, delayMs: 0 }] })

  let settings

  for (const page of h.app.windows()) if ((await page.title()) === 'OpenYap') settings = page

  assert.ok(settings, 'Settings window exists')

  await h.app.evaluate(({ app, BrowserWindow }) => {
    app.show()
    app.focus({ steal: true })

    BrowserWindow.getAllWindows()
      .find((window) => window.getTitle() === 'OpenYap')
      ?.focus()
  })

  await settings.reload()

  await settings.getByRole('link', { name: 'Settings', exact: true }).click()
  await settings.getByRole('radio', { name: 'Off', exact: true }).click()
  console.log('Sound set to Off in Settings.')
  await h.focus()

  // No history must show the same pill error channel as a failed dictation paste.
  await h.ax('post', 'f:59:c', 'f:58:co', 'd:9:co', 'w:30', 'u:9:co', 'f:58:c', 'f:59:-')

  await expect
    .poll(() => h.pill.evaluate(() => window.pasteNotice))
    .toEqual({
      kind: 'error',
      message: 'No dictation to paste yet.',
    })

  console.log('No-history notice observed.')

  const cdp = await h.pill.context().newCDPSession(h.pill)
  const screenshot = await cdp.send('Page.captureScreenshot', { format: 'png' })

  await writeFile(join(evidence, 'no-history.png'), Buffer.from(screenshot.data, 'base64'))
  await cdp.detach()

  const toggle = ['f:58:o', 'd:2:o', 'w:30', 'u:2:o', 'f:58:-']

  await h.ax('post', ...toggle)

  await expect
    .poll(() =>
      h.pill.evaluate(() => window.pasteSessions.some((session) => session.state === 'recording')),
    )
    .toBe(true)

  await expect
    .poll(() =>
      h.pill.evaluate(() => {
        const id = window.pasteSessions[0]?.id

        return Boolean(id && performance.getEntriesByName(`openyap:audio-signal:${id}`).length)
      }),
    )
    .toBe(true)

  await h.focus()
  await h.ax('post', ...toggle)

  const sessions = await h.delivered(1)

  assert.equal((await h.read()).text, text)
  assert.equal(await h.clipboard(), h.marker)

  const file = join(h.folder, 'paste-last-destination.txt')

  await writeFile(file, '')
  await exec('open', ['-a', 'TextEdit', file])

  await expect
    .poll(async () => {
      destination = (await h.ax('windows', h.target.bundleId)).find((window) =>
        window.title.includes('paste-last-destination.txt'),
      )

      return Boolean(destination)
    })
    .toBe(true)

  await h.ax('focus', h.target.bundleId, destination.pid, destination.title)

  // Keep Control and Option down until after TextEdit has read the pasted text.
  held = true
  await h.ax('post', 'f:59:c', 'f:58:co', 'd:9:co', 'w:30', 'u:9:co')
  await expect.poll(async () => (await h.read()).text).toBe(text)

  const whileHeld = await h.read()

  assert.equal(await h.clipboard(), h.marker)
  await h.ax('post', 'f:58:c', 'f:59:-')
  held = false
  assert.equal((await h.read()).text, text, 'Releasing the hotkey must not paste twice')

  assert.deepEqual(
    await h.pill.evaluate(() => window.pasteSessions),
    sessions,
    'Replay must not create or change a session',
  )

  const result = {
    source: sessions[0].target,
    destination: whileHeld,
    modifiersReleasedAfterTextArrived: true,
    pastedExactlyOnce: true,
    clipboardRestored: (await h.clipboard()) === h.marker,
    sessionCountUnchanged: sessions.length,
    proof:
      'Real app and Swift event tap; synthetic HID flagsChanged, key down/up; real TextEdit; fake microphone and local provider.',
  }

  await writeFile(join(evidence, 'result.json'), JSON.stringify(result, null, 2))
  console.log(JSON.stringify(result, null, 2))
  console.log(`Evidence: ${evidence}`)

  console.log(
    'PASS: Control+Option+V pasted plain text once before the modifiers were released and restored the clipboard.',
  )
} catch (error) {
  process.exitCode = 1
  console.error(error.stack ?? String(error))
} finally {
  if (h) {
    if (held) await h.ax('post', 'f:58:c', 'f:59:-')
    if (destination) {
      await h.ax('focus', h.target.bundleId, destination.pid, destination.title)
      await h.ax('key', 13)
    }

    await h.close()
  }
}
