import assert from 'node:assert/strict'
import { expect } from '@playwright/test'
import { harness, wait } from './paste-harness.mjs'

const optionD = ['d:58:o', 'w:20', 'd:2:o', 'w:40', 'u:2:o', 'w:20', 'u:58:-']
const rightOptionDown = ['d:61:o']
const rightOptionUp = ['u:61:-']

async function sessionsOf(h) {
  return h.pill.evaluate(() => window.pasteSessions)
}

async function recording(h, count) {
  await expect
    .poll(
      async () => (await sessionsOf(h)).filter((session) => session.state === 'recording').length,
      { timeout: 15_000 },
    )
    .toBe(1)

  await expect
    .poll(() =>
      h.pill.evaluate((index) => {
        const id = window.pasteSessions[index]?.id

        return Boolean(id && performance.getEntriesByName(`openyap:audio-signal:${id}`).length)
      }, count),
    )
    .toBe(true)
}

async function delivered(h, count) {
  const sessions = await h.delivered(count)

  return sessions
}

let h

try {
  const texts = ['Dictated by Option+D.\n', 'Dictated by holding Right Option.\n']

  h = await harness('textedit', { transcriptions: texts.map((text) => ({ text, delayMs: 0 })) })
  await h.focus()

  await h.ax('post', ...optionD)
  await recording(h, 0)
  await h.focus()
  await h.ax('post', ...optionD)
  await delivered(h, 1)

  let document = await h.read()

  assert.equal(
    document.text,
    texts[0],
    'Option+D must paste the text and leave no character in TextEdit',
  )

  assert.ok(!document.text.includes('∂'))

  console.log(
    `(a) Option+D toggled a recording on and off in TextEdit. Document: ${JSON.stringify(document.text)}`,
  )

  await h.focus()
  await h.ax('post', ...rightOptionDown)
  await recording(h, 1)
  await h.ax('post', 'w:400', ...rightOptionUp)
  await delivered(h, 2)
  document = await h.read()

  assert.equal(
    document.text,
    texts.join(''),
    'Hold must paste the second text and leave no stray character',
  )

  console.log(
    `(b) Holding Right Option recorded while held (at least 400 ms after the audio signal). Document: ${JSON.stringify(document.text)}`,
  )

  assert.equal(await h.clipboard(), h.marker)
  console.log(`Clipboard restored: ${(await h.clipboard()) === h.marker}`)

  const before = (await sessionsOf(h)).length

  await h.focus()
  await h.ax('post', ...rightOptionDown, 'w:100', ...rightOptionUp)

  await expect
    .poll(async () => (await sessionsOf(h)).at(-1)?.state, { timeout: 10_000 })
    .toBe('cancelled')

  await wait(1500)

  const sessions = await sessionsOf(h)

  assert.equal(sessions.length, before + 1)

  assert.equal(
    h.server.requests.filter((request) => request.path.endsWith('/audio/transcriptions')).length,
    2,
    'A cancelled hold must send no audio',
  )

  assert.equal((await h.read()).text, texts.join(''), 'A cancelled hold must paste nothing')

  console.log(
    `(d) A hold of 100 ms created a cancelled session and pasted nothing. Sessions: ${JSON.stringify(sessions.map((session) => session.state))}`,
  )

  const count = async () => (await sessionsOf(h)).length

  const settings = await (async () => {
    for (const candidate of h.app.windows())
      if ((await candidate.title()) === 'OpenYap') return candidate
    throw new Error('Settings window missing')
  })()

  const row = settings.getByRole('group', { name: 'Toggle' })

  async function cancelRecording() {
    await h.pill.evaluate(() => {
      window.openyap.cancel()
    })

    await expect.poll(async () => (await sessionsOf(h)).at(-1)?.state).toBe('cancelled')
  }

  await h.app.evaluate(({ app, BrowserWindow }) => {
    app.show()
    app.focus({ steal: true })

    BrowserWindow.getAllWindows()
      .find((window) => window.getTitle() === 'OpenYap')
      ?.focus()
  })

  await expect.poll(() => settings.evaluate(() => document.hasFocus())).toBe(true)

  let sessionCount = await count()

  await row.getByRole('button', { name: 'Record', exact: true }).click()
  await expect(row.getByTestId('toggle-shortcut')).toHaveText('Press keys…')
  await h.ax('post', ...optionD)
  await expect(row.getByTestId('toggle-shortcut')).toHaveText('Option + D')

  assert.equal(
    await count(),
    sessionCount,
    'While the recorder listens the tap must not take Option+D',
  )

  console.log(
    '(e) While the recorder listens, Option+D reaches the settings window and starts no recording',
  )

  await h.ax('post', ...optionD)
  await expect.poll(count).toBe(sessionCount + 1)
  await cancelRecording()

  console.log(
    '(e) After the recorder stops, Option+D records again with the settings window still focused',
  )

  sessionCount = await count()
  await row.getByRole('button', { name: 'Record', exact: true }).click()
  await expect(row.getByTestId('toggle-shortcut')).toHaveText('Press keys…')
  await h.focus()

  await expect
    .poll(() =>
      h.app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .find((window) => window.getTitle() === 'OpenYap')
          ?.isFocused(),
      ),
    )
    .toBe(false)

  await h.ax('post', ...optionD)
  await expect.poll(count).toBe(sessionCount + 1)
  await cancelRecording()
  assert.equal((await h.read()).text, texts.join(''), 'Nothing may reach TextEdit')

  console.log(
    '(e) Moving the focus to TextEdit during a recorder session brings the hotkeys back through the main process blur handler. Playwright fakes page focus, so the page never sees a blur here',
  )

  console.log(
    'PASS (a), (b), (d), (e): real app, real helper tap, synthetic HID events, real TextEdit, Chromium fake microphone, local fake provider',
  )
} catch (error) {
  process.exitCode = 1
  console.error(error.stack ?? String(error))
} finally {
  if (h) await h.close()
}

let unconfigured

try {
  unconfigured = await harness('textedit', {}, { configure: false })
  await unconfigured.focus()

  for (const [name, steps] of [
    ['Option+D', optionD],
    ['Right Option', [...rightOptionDown, 'w:400', ...rightOptionUp]],
  ]) {
    await unconfigured.pill.evaluate(() => {
      window.pasteNotice = null
    })

    await unconfigured.ax('post', ...steps)

    await expect
      .poll(() => unconfigured.pill.evaluate(() => window.pasteNotice))
      .toEqual({ kind: 'setup', message: 'Set up a transcription API key in Settings first.' })

    await wait(500)

    assert.deepEqual(
      await sessionsOf(unconfigured),
      [],
      `${name} with no transcription model must create no session`,
    )

    assert.equal((await unconfigured.read()).text, '', `${name} must leave TextEdit empty`)

    console.log(
      `(c) ${name} with no transcription model: no session, the setup notice is shown, TextEdit text ""`,
    )
  }

  console.log('PASS (c)')
} catch (error) {
  process.exitCode = 1
  console.error(error.stack ?? String(error))
} finally {
  if (unconfigured) await unconfigured.close()
}
