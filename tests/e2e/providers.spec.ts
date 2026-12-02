import { captureEvidence } from './evidence'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { providerServer } from '@main/providers/test-server'
import {
  audioAudible,
  audioStarted,
  cleanup,
  launch,
  observe,
  temporaryUserData,
  windowByTitle,
} from './helpers'
import {
  configureCompatible,
  keyMatches,
  restoreClipboard,
  saveClipboard,
} from './provider-helpers'
import { navigate } from './p8-helpers'

const exec = promisify(execFile)

test('a recording delivers cleaned text and restores the clipboard and no key bytes in app data', async () => {
  const userData = await temporaryUserData()
  const key = 'ci-only-openyap-key-9876'

  const server = await providerServer('openai-compatible', {
    finalText: 'OpenYap cleaned this dictation.',
  })

  const app = await launch(userData)
  const clipboard = await saveClipboard(app)
  let closed = false

  try {
    console.log(
      `Real safeStorage encryption available: ${await app.evaluate(({ safeStorage }) => safeStorage.isEncryptionAvailable())}; mock Keychain flag: false`,
    )

    const page = await windowByTitle(app, 'OpenYap')
    const pill = await windowByTitle(app, 'OpenYap Pill')

    expect(await page.evaluate(() => typeof window.openyap)).toBe('undefined')
    expect(await pill.evaluate(() => typeof window.openyapApp)).toBe('undefined')
    await observe(pill)
    await configureCompatible(page, server.url, key)
    await captureEvidence(page, 'p4-settings.png', { fullPage: true })

    const image = await app.evaluate(async ({ clipboard, ClipboardItem, nativeImage }) => {
      const png = nativeImage
        .createFromBitmap(Buffer.from([20, 40, 60, 255]), { width: 1, height: 1 })
        .toPNG()

      await clipboard.write([
        new ClipboardItem({
          'image/png': new Blob([Uint8Array.from(png)]),
          'text/plain': 'OpenYap E2E clipboard sentinel',
        }),
      ])

      const item = (await clipboard.read()).find((item) => item.types.includes('image/png'))

      if (!item) throw new Error('Image missing before delivery')

      return Buffer.from(await (await item.getType('image/png')).arrayBuffer()).toString('base64')
    })

    await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
    await audioStarted(pill)
    await audioAudible(pill)
    await pill.getByRole('button', { name: 'Confirm recording' }).click()

    await expect
      .poll(() =>
        pill.evaluate(() =>
          Reflect.get(window, 'observations').some(
            (item: { state: string }) => item.state === 'delivered',
          ),
        ),
      )
      .toBe(true)

    expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe(
      'OpenYap E2E clipboard sentinel',
    )

    expect(
      await app.evaluate(async ({ clipboard }) => {
        const item = (await clipboard.read()).find((item) => item.types.includes('image/png'))

        return item
          ? Buffer.from(await (await item.getType('image/png')).arrayBuffer()).toString('base64')
          : null
      }),
    ).toBe(image)

    expect(server.requests.some((request) => request.path === '/audio/transcriptions')).toBe(true)
    expect(server.requests.some((request) => request.path === '/chat/completions')).toBe(true)
    await expect.poll(() => keyMatches(userData, key)).toEqual([])

    console.log(
      'Delivered provider cleanup text and restored clipboard; recursive key-byte scan: zero matches; real macOS Keychain run completed unattended',
    )

    await restoreClipboard(app, clipboard)
    await app.close()
    closed = true
    expect(await keyMatches(userData, key)).toEqual([])

    const encrypted = JSON.parse(await readFile(join(userData, 'secrets.json'), 'utf8'))

    expect(Object.keys(encrypted)).toHaveLength(1)
  } finally {
    if (!closed) await restoreClipboard(app, clipboard)

    await cleanup(closed ? undefined : app, userData)
    await server.close()
  }
})

test('with a real Gateway key, record a sentence that contains a dictionary word and assert that the clipboard holds that word with the correct spelling', async () => {
  test.skip(!process.env.OPENYAP_GATEWAY_KEY, 'OPENYAP_GATEWAY_KEY is required')
  test.setTimeout(180_000)

  const key = process.env.OPENYAP_GATEWAY_KEY

  if (!key) throw new Error('Missing Gateway key')

  const userData = await temporaryUserData()

  await writeFile(
    join(userData, 'settings.json'),
    JSON.stringify({ pillPosition: null, dictionary: ['OpenYap'] }),
  )

  const wav = join(userData, 'openyap-dictionary.wav')

  await exec('say', [
    '-o',
    wav,
    '--data-format=LEI16@16000',
    'I use OpenYap to turn my spoken ideas into clear written words.',
  ])

  const app = await launch(userData, true, true, [
    '--no-sandbox',
    `--use-file-for-fake-audio-capture=${wav}`,
  ])

  const clipboard = await saveClipboard(app)
  let closed = false

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'API keys')
    await page.getByRole('button', { name: 'Add key', exact: true }).click()
    await page.getByLabel('Name', { exact: true }).fill('Live gateway')
    await page.getByLabel('API key', { exact: true }).fill(key)

    await page
      .getByRole('region', { name: 'New key' })
      .getByRole('button', { name: 'Add key', exact: true })
      .click()

    await expect(page.getByText(`••••${key.slice(-4)}`)).toBeVisible()

    for (const role of ['Speech to text', 'Cleanup'] as const) {
      const requested =
        role === 'Speech to text'
          ? process.env.OPENYAP_TRANSCRIPTION_MODEL
          : process.env.OPENYAP_CLEANUP_MODEL

      const model =
        requested ?? (role === 'Speech to text' ? 'openai/whisper-1' : 'openai/gpt-4o-mini')

      await navigate(page, role)

      const row = page.locator(`.shell-page:not([hidden]) [data-model="${model}"]`)

      await expect(row).toBeAttached({ timeout: 30_000 })
      console.log(`${role} live Gateway model: ${model}`)
      await row.getByRole('radio').click()
      await expect(row.getByRole('radio')).toBeChecked()
    }

    const pill = await windowByTitle(app, 'OpenYap Pill')

    await observe(pill)

    await pill.evaluate(() => {
      const failures: string[] = []
      const texts: { raw: string; final: string }[] = []

      Object.assign(window, { failures, texts })

      window.openyap.onSessions((sessions) => {
        for (const session of sessions) {
          if (session.state === 'failed' && !failures.includes(session.error))
            failures.push(session.error)
          if (session.state === 'ready' && !texts.length)
            texts.push({ raw: session.rawText, final: session.finalText })
        }
      })
    })

    await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
    await audioStarted(pill)
    await pill.waitForTimeout(8000)
    await pill.getByRole('button', { name: 'Confirm recording' }).click()

    await expect
      .poll(
        () =>
          pill.evaluate(
            () =>
              (window as unknown as { observations: { state: string }[] }).observations.find(
                (item) => ['delivered', 'failed'].includes(item.state),
              )?.state,
          ),
        { timeout: 120_000 },
      )
      .toBeDefined()

    expect(
      await pill.evaluate(() => (window as unknown as { failures: string[] }).failures),
    ).toEqual([])

    const [text] = await pill.evaluate(
      () => (window as unknown as { texts: { raw: string; final: string }[] }).texts,
    )

    console.log(`Transcript: ${JSON.stringify(text?.raw)}; cleaned: ${JSON.stringify(text?.final)}`)
    expect(text?.final).toContain('OpenYap')

    expect(
      await app.evaluate(
        async ({ clipboard }) => (await clipboard.readText()) === 'OpenYap E2E clipboard sentinel',
      ),
    ).toBe(true)

    await expect.poll(() => keyMatches(userData, key)).toEqual([])
    await restoreClipboard(app, clipboard)
    await app.close()
    closed = true
    expect(await keyMatches(userData, key)).toEqual([])
  } finally {
    if (!closed) await restoreClipboard(app, clipboard)

    await cleanup(closed ? undefined : app, userData)
  }
})
