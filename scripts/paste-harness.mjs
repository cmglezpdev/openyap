import { execFile, spawn } from 'node:child_process'
import { mkdtemp, realpath, rm, writeFile, mkdir } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { _electron, expect } from '@playwright/test'
import { providerServer } from '../src/main/providers/test-server.ts'

const exec = promisify(execFile)

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export async function harness(kind = 'textedit', providerOptions = {}, { configure = true } = {}) {
  const directory = await realpath(await mkdtemp('/tmp/openyap-p5-'))
  const driver = join(directory, 'accessibility')
  let app
  let savedClipboard
  let server
  let target

  async function ax(...args) {
    const { stdout } = await exec(driver, args.map(String))

    return stdout.trim() ? JSON.parse(stdout) : null
  }

  async function close() {
    try {
      if (target) {
        await ax('focus', target.bundleId, target.pid, target.title)
        await ax('key', 1)
        await ax('key', 13)
        if (kind === 'cursor') await ax('stop', target.bundleId, target.pid)
      }
    } finally {
      try {
        if (app && savedClipboard) await restoreClipboard(app, savedClipboard)
      } finally {
        if (app) await app.close()
        if (server) await server.close()

        await rm(directory, { recursive: true, force: true })
      }
    }

    if (app && savedClipboard)
      console.log('Original clipboard restored; temporary target document closed.')
  }

  try {
    await exec('swiftc', [resolve('scripts/paste-accessibility.swift'), '-o', driver])
    console.log(`Native permissions: ${JSON.stringify(await ax('trust'))}`)
    server = await providerServer('openai-compatible', providerOptions)

    const userData = join(directory, 'app-data')
    const env = { ...process.env }

    for (const name of Object.keys(env))
      if (name.startsWith('VSCODE_') || name.startsWith('CURSOR_')) delete env[name]
    for (const name of [
      'ELECTRON_RUN_AS_NODE',
      'ELECTRON_RENDERER_URL',
      'OPENYAP_PERF',
      'OPENYAP_PLATFORM',
      'OPENYAP_ACCESSIBILITY',
      'OPENYAP_GATEWAY_KEY',
    ])
      delete env[name]

    app = await _electron.launch({
      args: [
        '.',
        `--user-data-dir=${userData}`,
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
      ],
      env,
    })

    if ((await app.evaluate(({ app }) => app.getPath('userData'))) !== userData)
      throw new Error('App data isolation failed')

    savedClipboard = await app.evaluate(async ({ clipboard }) =>
      Promise.all(
        (await clipboard.read()).map((item) =>
          Promise.all(
            item.types.map(async (type) => {
              const value = await item.getType(type)

              return value instanceof Blob
                ? {
                    type,
                    kind: 'blob',
                    data: Buffer.from(await value.arrayBuffer()).toString('base64'),
                  }
                : { type, kind: 'bookmark', data: value }
            }),
          ),
        ),
      ),
    )

    async function window(title) {
      let page

      await expect
        .poll(async () => {
          for (const candidate of app.windows())
            if ((await candidate.title()) === title) page = candidate

          return Boolean(page)
        })
        .toBe(true)

      return page
    }

    const page = await window('OpenYap')

    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()

    if (configure) {
      const card = page.locator('[data-slot="card"][aria-label="Transcription"]')

      await card.getByLabel('Provider', { exact: true }).selectOption('openai-compatible')
      await card.getByLabel('Base URL', { exact: true }).fill(server.url)
      await card.getByLabel('New API key', { exact: true }).fill('local-paste-fixture-key-9876')
      await card.getByRole('button', { name: 'Add key', exact: true }).click()
      await expect(card.getByLabel('New API key', { exact: true })).toHaveValue('')
      await card.getByLabel('Model', { exact: true }).fill('whisper-1')
      await card.getByRole('button', { name: 'Save', exact: true }).click()
      await expect(card.getByRole('status')).toHaveText('Saved')
    }

    const pill = await window('OpenYap Pill')

    await pill.evaluate(() => {
      window.pasteSessions = []
      window.pasteNotice = null

      window.openyap.onSessions((sessions) => {
        window.pasteSessions = sessions
      })

      window.openyap.onNotice((notice) => {
        window.pasteNotice = notice
      })
    })

    await app.evaluate(({ app }) => {
      app.hide()
    })

    const folder = join(directory, 'p5-paste-workspace')

    await mkdir(folder)

    const file = join(folder, `p5-${basename(directory)}.txt`)

    await writeFile(file, '')

    const bundleId = kind === 'cursor' ? 'com.todesktop.230313mzl4w4u92' : 'com.apple.TextEdit'

    if (kind === 'cursor') {
      const cursorData = join(directory, 'cursor-data')

      await mkdir(join(cursorData, 'User'), { recursive: true })

      await writeFile(
        join(cursorData, 'User/settings.json'),
        JSON.stringify({
          'editor.accessibilitySupport': 'on',
          'security.workspace.trust.enabled': false,
          'workbench.startupEditor': 'none',
          'window.restoreWindows': 'none',
        }),
      )

      await exec(
        '/Applications/Cursor.app/Contents/Resources/app/bin/cursor',
        [
          '--new-window',
          '--force-renderer-accessibility',
          '--user-data-dir',
          cursorData,
          '--extensions-dir',
          join(directory, 'extensions'),
          folder,
          file,
        ],
        { env },
      )
    } else await exec('open', ['-a', 'TextEdit', file])

    await expect
      .poll(
        async () => {
          const windows = await ax('windows', bundleId)

          target = windows.find((item) => item.title.includes(basename(file)))

          return Boolean(target)
        },
        { timeout: 30_000 },
      )
      .toBe(true)

    target.bundleId = bundleId

    console.log(
      `Focused editor: ${JSON.stringify(await ax('focus', bundleId, target.pid, target.title))}`,
    )

    console.log(`Isolated target: ${JSON.stringify(target)}`)

    if (kind === 'cursor') {
      await ax('key', 18)
      await wait(300)
    }

    const marker = `OpenYap clipboard marker ${basename(directory)}`

    await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), marker)

    async function record() {
      await ax('focus', bundleId, target.pid, target.title)

      const before = await pill.evaluate(() => window.pasteSessions.length)

      await pill.evaluate(() => {
        window.openyap.toggle()
      })

      await expect
        .poll(() =>
          pill.evaluate(() =>
            window.pasteSessions.some((session) => session.state === 'recording'),
          ),
        )
        .toBe(true)

      await expect
        .poll(() =>
          pill.evaluate((index) => {
            const id = window.pasteSessions[index]?.id

            return Boolean(id && performance.getEntriesByName(`openyap:audio-signal:${id}`).length)
          }, before),
        )
        .toBe(true)

      await ax('focus', bundleId, target.pid, target.title)

      const stopAt = performance.now()

      await pill.evaluate(() => {
        window.openyap.toggle()
      })

      await expect
        .poll(() =>
          pill.evaluate((index) => window.pasteSessions[index]?.state !== 'recording', before),
        )
        .toBe(true)

      await expect
        .poll(
          () =>
            server.requests.filter((request) => request.path.endsWith('/audio/transcriptions'))
              .length,
        )
        .toBe(before + 1)

      return { index: before, stopAt }
    }

    async function delivered(count) {
      await expect
        .poll(
          async () => {
            const sessions = await pill.evaluate(() => window.pasteSessions)
            const failed = sessions.find((session) => session.state === 'failed')

            if (failed) throw new Error(failed.error)

            return sessions.filter((session) => session.state === 'delivered').length
          },
          { timeout: 30_000 },
        )
        .toBe(count)

      return pill.evaluate(() => window.pasteSessions)
    }

    return {
      app,
      pill,
      server,
      directory,
      target,
      marker,
      folder,
      ax,
      record,
      delivered,
      close,
      read: () => ax('read', bundleId, target.pid),
      focus: () => ax('focus', bundleId, target.pid, target.title),
      clipboard: () => app.evaluate(({ clipboard }) => clipboard.readText()),
    }
  } catch (error) {
    await close()
    throw error
  }
}

export async function restoreClipboard(app, items) {
  await app.evaluate(async ({ clipboard, ClipboardItem }, saved) => {
    const nonempty = saved.filter((item) => item.length > 0)

    if (!nonempty.length) {
      clipboard.clear()

      return
    }

    await clipboard.write(
      nonempty.map(
        (item) =>
          new ClipboardItem(
            Object.fromEntries(
              item.map((value) => [
                value.type,
                value.kind === 'bookmark'
                  ? value.data
                  : new Blob([Uint8Array.from(Buffer.from(value.data, 'base64'))]),
              ]),
            ),
          ),
      ),
    )
  }, items)
}

export function rawHelper() {
  const child = spawn(resolve('native/macos-helper/.build/release/openyap-helper'), [], {
    stdio: 'pipe',
  })

  let buffer = ''
  let pending
  let id = 0

  child.stderr.on('data', (data) => {
    process.stderr.write(data)
  })

  child.stdout.on('data', (data) => {
    buffer += data

    let newline

    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline)

      buffer = buffer.slice(newline + 1)

      const reply = JSON.parse(line)
      const request = pending

      pending = undefined
      if (!request) throw new Error('Unsolicited helper reply')
      if (reply.ok) request.resolve({ ...reply, replyAt: process.hrtime.bigint() })
      else request.reject(new Error(JSON.stringify(reply.error)))
    }
  })

  child.on('error', (error) => {
    pending?.reject(error)
  })

  child.on('exit', (code) => {
    pending?.reject(new Error(`Helper exited ${code}`))
  })

  function request(message) {
    if (pending) throw new Error('Only one live helper request at a time')

    return new Promise((resolve, reject) => {
      pending = { resolve, reject }
      child.stdin.write(JSON.stringify({ id: ++id, ...message }) + '\n')
    })
  }

  return {
    paste: (text) => request({ command: 'paste', text }),
    settle: () => request({ command: 'settle' }),
    close() {
      child.stdin.end()
    },
  }
}
