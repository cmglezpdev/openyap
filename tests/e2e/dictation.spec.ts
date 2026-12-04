import { readdir, stat } from 'node:fs/promises'
import { createServer, request } from 'node:http'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { providerServer } from '@main/providers/test-server'
import { audioAudible, cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { configureCompatible, restoreClipboard, saveClipboard } from './provider-helpers'

test('saving models enables the pill and overlapping dictations keep their audio and text in order', async () => {
  const userData = await temporaryUserData()

  const options = {
    finalText: 'First dictation.',
    transcriptions: [
      { text: 'first dictation', delayMs: 0 },
      { text: 'second dictation', delayMs: 0 },
    ],
  }

  const server = await providerServer('openai-compatible', options)
  const firstTranscription = Promise.withResolvers<void>()
  let transcriptionCount = 0

  // Hold the first response until the second recording starts, regardless of machine speed.
  const proxy = createServer((incoming, outgoing) => {
    const hold = incoming.url === '/audio/transcriptions' && transcriptionCount++ === 0

    const upstream = request(
      `${server.url}${incoming.url}`,
      { method: incoming.method, headers: incoming.headers },
      async (response) => {
        if (hold) await firstTranscription.promise

        outgoing.writeHead(response.statusCode ?? 500, response.headers)
        response.pipe(outgoing)
      },
    )

    incoming.pipe(upstream)
  })

  await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve))

  const address = proxy.address()

  if (!address || typeof address === 'string') throw new Error('Missing proxy address')

  const app = await launch(userData)
  const clipboard = await saveClipboard(app)

  try {
    const page = await windowByTitle(app, 'OpenYap')
    const pill = await windowByTitle(app, 'OpenYap Pill')
    const capsule = pill.locator('.capsule')

    await expect(capsule).toHaveAttribute('aria-disabled', 'true')
    await configureCompatible(page, `http://127.0.0.1:${address.port}`, 'dictation-fixture-1234')
    await expect(capsule).toHaveAttribute('aria-disabled', 'false')

    const delivered = await pill.evaluateHandle(() => {
      const ids = new Set<string>()

      window.openyap.onSessions((sessions) => {
        for (const session of sessions) if (session.state === 'delivered') ids.add(session.id)
      })

      return ids
    })

    const start = pill.getByRole('button', { name: 'Start recording', exact: true })
    const confirm = pill.getByRole('button', { name: 'Confirm recording', exact: true })

    await start.click()
    await audioAudible(pill)
    await confirm.click()

    await expect
      .poll(() => server.requests.filter(({ path }) => path === '/audio/transcriptions').length)
      .toBe(1)

    await start.click()
    await expect(pill.locator('[data-state="recording"]')).toHaveCount(1)
    await expect(pill.locator('[data-state="transcribing"]')).toHaveCount(1)
    await audioAudible(pill)
    firstTranscription.resolve()
    await expect.poll(() => delivered.evaluate((ids) => ids.size)).toBe(1)

    options.finalText = 'Second dictation.'
    await confirm.click()
    await expect.poll(() => delivered.evaluate((ids) => ids.size)).toBe(2)

    for (const path of ['/audio/transcriptions', '/chat/completions'])
      expect(server.requests.filter((request) => request.path === path)).toHaveLength(2)

    const directory = join(userData, 'recordings')

    await expect.poll(() => readdir(directory)).toHaveLength(2)
    for (const file of await readdir(directory))
      expect((await stat(join(directory, file))).size).toBeGreaterThan(1024)

    await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible()

    // History lists the most recent dictation first.
    await expect(page.locator('[data-history-id]')).toContainText([
      'Second dictation.',
      'First dictation.',
    ])
  } finally {
    firstTranscription.resolve()
    await restoreClipboard(app, clipboard)
    await cleanup(app, userData)

    await new Promise<void>((resolve, reject) => {
      proxy.close((error) => (error ? reject(error) : resolve()))
    })

    await server.close()
  }
})
