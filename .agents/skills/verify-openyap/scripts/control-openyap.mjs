#!/usr/bin/env node
// Drives one isolated OpenYap instance for verification. See ../SKILL.md for the commands.
// `launch` starts a detached daemon that owns the Electron app, a fake provider server, and a
// throwaway user-data directory. Every other command talks to that daemon over 127.0.0.1.
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  appendFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { closeSync, openSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify, stripVTControlCharacters } from 'node:util'

const exec = promisify(execFile)
const script = fileURLToPath(import.meta.url)
const repo = resolve(dirname(script), '../../../..')
const artifactsRoot = join(repo, 'verify-artifacts')
const stateDir = join(artifactsRoot, '.state')
const titles = { main: 'OpenYap', settings: 'OpenYap', pill: 'OpenYap Pill' }

const booleans = new Set([
  'visible',
  'real-platform',
  'force',
  'full-page',
  'enabled',
  'disabled',
  'in-viewport',
  'loose',
  'help',
  'clear',
])

function parse(argv) {
  const args = {}

  for (let index = 0; index < argv.length; index++) {
    const item = argv[index]

    if (!item.startsWith('--')) throw new Error(`Unexpected argument: ${item}`)

    const key = item.slice(2)

    if (booleans.has(key)) args[key] = true
    else {
      if (index + 1 >= argv.length) throw new Error(`Missing value for --${key}`)

      args[key] = argv[++index]
    }
  }

  return args
}

const statePath = (name) => join(stateDir, `${name}.json`)

const readState = async (name) =>
  JSON.parse(await readFile(statePath(name), 'utf8').catch(() => 'null'))

const alive = (pid) => {
  try {
    process.kill(pid, 0)

    return true
  } catch {
    return false
  }
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms))

async function newestMtime(directory) {
  let newest = 0

  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)

    if (entry.isDirectory()) {
      if (entry.name !== '.build' && entry.name !== 'node_modules')
        newest = Math.max(newest, await newestMtime(path))
    } else newest = Math.max(newest, (await stat(path)).mtimeMs)
  }

  return newest
}

async function buildInfo() {
  const built = await stat(join(repo, 'out/main/index.js')).then(
    (value) => value.mtimeMs,
    () => null,
  )

  const source = Math.max(
    await newestMtime(join(repo, 'src')),
    await newestMtime(join(repo, 'native/macos-helper')),
  )

  return { built, source, exists: built !== null, stale: built === null || source > built }
}

async function tree(directory, base = directory) {
  const found = []

  for (const entry of await readdir(directory, { withFileTypes: true }).catch(() => [])) {
    const path = join(directory, entry.name)

    if (entry.isDirectory()) found.push(...(await tree(path, base)))
    else if (entry.isFile())
      found.push({
        path: relative(base, path),
        bytes: (await stat(path).catch(() => ({ size: 0 }))).size,
      })
  }

  return found
}

// ---------------------------------------------------------------- daemon

async function daemon(name, options) {
  const { _electron, expect } = await import('@playwright/test')
  const { providerServer } = await import(join(repo, 'src/main/providers/test-server.ts'))
  const run = `${name}-${new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)}`
  const artifacts = join(artifactsRoot, run)

  await mkdir(artifacts, { recursive: true })

  const log = async (entry) =>
    appendFile(
      join(artifacts, 'actions.jsonl'),
      `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`,
    )

  const userData = await realpath(await mkdtemp(join(tmpdir(), 'openyap-verify-')))
  const provider = await providerServer('openai-compatible', options.provider)
  const token = crypto.randomUUID()
  let app
  let stopping = false

  // Same environment as tests/e2e/helpers.ts: no real paste, no Dock icon, no focus change.
  const env = {}

  for (const [key, value] of Object.entries(process.env)) if (value !== undefined) env[key] = value
  for (const key of [
    'ELECTRON_RUN_AS_NODE',
    'ELECTRON_RENDERER_URL',
    'OPENYAP_PERF',
    'OPENYAP_GATEWAY_KEY',
    'OPENYAP_CONFIG_DIR',
  ])
    delete env[key]
  // --real-platform also drops a clipboard-only override inherited from the shell.
  if (options.realPlatform) delete env.OPENYAP_PLATFORM
  else env.OPENYAP_PLATFORM = 'clipboard-only'

  env.OPENYAP_ACCESSIBILITY = options.accessibility
  env.OPENYAP_MICROPHONE = options.microphone
  if (options.visible) delete env.OPENYAP_BACKGROUND
  else env.OPENYAP_BACKGROUND = '1'

  async function page(which = 'settings') {
    const title = titles[which]

    if (!title) throw new Error(`Unknown window "${which}". Use settings or pill.`)

    const deadline = Date.now() + 10_000

    for (;;) {
      for (const candidate of app.windows()) {
        if (!candidate.isClosed() && (await candidate.title().catch(() => null)) === title) {
          await candidate.waitForLoadState('domcontentloaded')

          return candidate
        }
      }

      if (Date.now() > deadline) throw new Error(`Window missing: ${title}`)

      await wait(100)
    }
  }

  async function observe() {
    const pill = await page('pill')

    await pill.evaluate(() => {
      if (Reflect.get(window, 'verifyLog')) return

      const verifyLog = { sessions: [], notices: [], configured: [] }

      Object.assign(window, { verifyLog })

      const seen = new Map()

      window.openyap.onSessions((sessions) => {
        for (const session of sessions) {
          if (seen.get(session.id) === session.state) continue

          seen.set(session.id, session.state)
          verifyLog.sessions.push({ ...session, at: Math.round(performance.now()) })
        }
      })

      window.openyap.onNotice((notice) => {
        verifyLog.notices.push({ notice, at: Math.round(performance.now()) })
      })

      window.openyap.onConfigured((configured) => {
        verifyLog.configured.push({ configured, at: Math.round(performance.now()) })
      })
    })

    return pill
  }

  function locate(root, a) {
    let scope = root

    if (a.section) scope = scope.locator(`section[aria-label="${a.section}"]`)
    if (a.group) scope = scope.getByRole('group', { name: a.group, exact: true })
    if (a.role)
      return scope.getByRole(a.role, a.name === undefined ? {} : { name: a.name, exact: !a.loose })
    if (a.label) return scope.getByLabel(a.label, { exact: true })
    if (a.testid) return scope.getByTestId(a.testid)
    if (a.text) return scope.getByText(a.text, { exact: !a.loose })
    if (a.css) return scope.locator(a.css)
    if (scope === root)
      throw new Error(
        'Give a target: --role [--name], --label, --testid, --text, --css, --section or --group',
      )

    return scope
  }

  const out = (path) => resolve(artifacts, path)
  const timeout = (a) => Number(a.timeout ?? 10_000)

  const commands = {
    async 'app-menu'(a) {
      return app.evaluate(({ Menu }, id) => {
        const menu = Menu.getApplicationMenu()

        if (!menu) throw new Error('Application menu is missing')

        const items = menu.items.map((item) => ({
          label: item.label,
          role: item.role,
          submenu: item.submenu?.items.map((child) => ({
            type: child.type,
            id: child.id,
            label: child.label,
            role: child.role,
            enabled: child.enabled,
          })),
        }))

        if (id) {
          const item = menu.getMenuItemById(id)

          if (!item || !item.enabled) throw new Error(`Unavailable application menu item: ${id}`)

          item.click()
        }

        return { items, clicked: id ?? null }
      }, a.id)
    },
    async tray(a) {
      return app.evaluate(({ Menu }, id) => {
        const menu = Reflect.get(globalThis, 'verifyTrayMenu')

        if (!(menu instanceof Menu))
          throw new Error(
            'Start then cancel a recording from the pill first to capture a tray menu rebuild',
          )

        const items = menu.items.map((item) => ({
          type: item.type,
          id: item.id,
          label: item.label,
          enabled: item.enabled,
          accelerator: item.accelerator ?? null,
          registerAccelerator: item.registerAccelerator,
        }))

        if (id) {
          const item = menu.getMenuItemById(id)

          if (!item || !item.enabled) throw new Error(`Unavailable tray item: ${id}`)

          item.click()
        }

        return { items, clicked: id ?? null }
      }, a.id)
    },
    async provider(a) {
      if (a.clear) {
        delete options.provider.transcriptionError
        delete options.provider.cleanupError
        delete options.provider.error
      }

      for (const [flag, option] of [
        ['transcription-error', 'transcriptionError'],
        ['cleanup-error', 'cleanupError'],
        ['raw-text', 'rawText'],
        ['final-text', 'finalText'],
      ]) {
        if (a[flag] !== undefined) options.provider[option] = a[flag]
      }

      return { provider: options.provider }
    },
    async restart() {
      const previousPid = app.process().pid

      await app.close()
      await startApp()
      await writeFile(statePath(name), JSON.stringify(state, null, 2))

      return { previousPid, pid: app.process().pid, userData, artifacts }
    },
    async doctor() {
      const build = await buildInfo()
      const pid = app.process().pid

      const windows = await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .map((window) => window.getTitle())
          .sort(),
      )

      const info = await app.evaluate(({ app }) => ({
        userData: app.getPath('userData'),
        appPath: app.getAppPath(),
        version: process.versions.electron,
        platform: process.env.OPENYAP_PLATFORM,
        accessibility: process.env.OPENYAP_ACCESSIBILITY,
        microphone: process.env.OPENYAP_MICROPHONE,
        background: process.env.OPENYAP_BACKGROUND === '1',
      }))

      // The probe is marked so `requests` can leave it out and list only what the app sent.
      const providerUp = await fetch(`${provider.url}/models`, {
        headers: { 'x-openyap-verify': 'doctor' },
      }).then(
        (response) => response.ok,
        () => false,
      )

      // The Notch position renders no capsule, so the pill cannot report it there.
      const capsule = windows.includes(titles.pill)
        ? (await page('pill')).locator('.capsule')
        : null

      const configured =
        capsule && (await capsule.count()) > 0
          ? (await capsule.getAttribute('data-configured')) === 'true'
          : null

      const checks = {
        appProcessAlive: alive(pid),
        ownsUserData: info.userData === userData,
        runsThisCheckout: info.appPath === repo,
        platformAsLaunched: options.realPlatform
          ? info.platform === undefined
          : info.platform === 'clipboard-only',
        pillWindowOpen: windows.includes(titles.pill),
        buildMatchesLaunch: build.built === state.builtAt,
        buildNotStale: !build.stale,
        providerUp,
      }

      return {
        ok: Object.values(checks).every(Boolean),
        checks,
        name,
        run,
        pid,
        daemonPid: process.pid,
        windows,
        ...info,
        configured,
        providerUrl: provider.url,
        artifacts,
        head: state.head,
      }
    },
    async click(a) {
      await locate(await page(a.window), a).click({
        timeout: timeout(a),
        force: Boolean(a.force),
        button: a.button ?? 'left',
        clickCount: Number(a['click-count'] ?? 1),
      })

      return a['observe-css']
        ? commands.measure({
            ...a,
            css: a['observe-css'],
            role: undefined,
            name: undefined,
            section: undefined,
            group: undefined,
            label: undefined,
            testid: undefined,
            text: undefined,
          })
        : {}
    },
    async hover(a) {
      if (a.x !== undefined) {
        await (await page(a.window)).mouse.move(Number(a.x), Number(a.y ?? 0))

        return {}
      }

      await locate(await page(a.window), a).hover({ timeout: timeout(a), force: Boolean(a.force) })

      return {}
    },
    async scroll(a) {
      await (await page(a.window)).mouse.wheel(Number(a.dx ?? 0), Number(a.dy ?? 0))

      return {}
    },
    async fill(a) {
      await locate(await page(a.window), a).fill(String(a.value ?? ''), { timeout: timeout(a) })

      return {}
    },
    async select(a) {
      const choice =
        a['option-label'] === undefined ? String(a.value) : { label: a['option-label'] }

      return {
        selected: await locate(await page(a.window), a).selectOption(choice, {
          timeout: timeout(a),
        }),
      }
    },
    async press(a) {
      await (await page(a.window)).keyboard.press(a.key)

      return {}
    },
    async keydown(a) {
      await (await page(a.window)).keyboard.down(a.key)

      return {}
    },
    async keyup(a) {
      await (await page(a.window)).keyboard.up(a.key)

      return {}
    },
    async text(a) {
      return { texts: await locate(await page(a.window), a).allInnerTexts() }
    },
    async value(a) {
      return { value: await locate(await page(a.window), a).inputValue({ timeout: timeout(a) }) }
    },
    async attr(a) {
      return {
        value: await locate(await page(a.window), a).getAttribute(a.attr, { timeout: timeout(a) }),
      }
    },
    async media(a) {
      if (!['reduce', 'no-preference'].includes(a.motion))
        throw new Error('Use --motion reduce or no-preference')

      await (await page(a.window)).emulateMedia({ reducedMotion: a.motion })

      return { motion: a.motion }
    },
    async measure(a) {
      const samples = Number(a.samples ?? 30)

      if (!Number.isInteger(samples) || samples < 1 || samples > 120)
        throw new Error('Use --samples between 1 and 120')

      const frames = await locate(await page(a.window), a).evaluateAll(
        async (elements, samples) => {
          const frames = []
          const started = performance.now()

          for (let index = 0; index < samples; index++) {
            frames.push({
              ms: performance.now() - started,
              elements: elements.map((element) => ({
                connected: element.isConnected,
                rect: element.getBoundingClientRect().toJSON(),
                attributes: Object.fromEntries(
                  [...element.attributes].map(({ name, value }) => [name, value]),
                ),
                transform: getComputedStyle(element).transform,
                opacity: getComputedStyle(element).opacity,
                animations: element.getAnimations().map((animation) => ({
                  name:
                    animation instanceof CSSAnimation
                      ? animation.animationName
                      : animation.constructor.name,
                  state: animation.playState,
                  currentTime: animation.currentTime,
                  timing: animation.effect?.getTiming(),
                  keyframes: animation.effect?.getKeyframes(),
                })),
              })),
            })

            if (index + 1 < samples) await new Promise((done) => setTimeout(done, 16))
          }

          return frames
        },
        samples,
      )

      if (a.path) {
        await mkdir(dirname(out(a.path)), { recursive: true })
        await writeFile(out(a.path), `${JSON.stringify(frames, null, 2)}\n`)
      }

      return { frames, path: a.path ? out(a.path) : null }
    },
    async style(a) {
      if (!a.prop) throw new Error('Give --prop <CSS property>')

      return {
        values: await locate(await page(a.window), a).evaluateAll(
          (elements, property) =>
            elements.map((element) => getComputedStyle(element).getPropertyValue(property)),
          a.prop,
        ),
      }
    },
    async rect(a) {
      return {
        rects: await locate(await page(a.window), a).evaluateAll((elements) =>
          elements.map((element) => ({
            ...element.getBoundingClientRect().toJSON(),
            clientHeight: element.clientHeight,
            scrollTop: element.scrollTop,
            scrollHeight: element.scrollHeight,
            viewport: { width: innerWidth, height: innerHeight },
          })),
        ),
      }
    },
    async count(a) {
      return { count: await locate(await page(a.window), a).count() }
    },
    async wait(a) {
      const target = locate(await page(a.window), a)
      const options = { timeout: timeout(a) }
      const checked = []

      if (a.count !== undefined) {
        await expect(target).toHaveCount(Number(a.count), options)
        checked.push(`count=${a.count}`)
      }
      if (a['has-text'] !== undefined) {
        await expect(target).toContainText(a['has-text'], options)
        checked.push('has-text')
      }
      if (a['text-is'] !== undefined) {
        await expect(target).toHaveText(a['text-is'], options)
        checked.push('text-is')
      }
      if (a['value-is'] !== undefined) {
        await expect(target).toHaveValue(a['value-is'], options)
        checked.push('value-is')
      }
      if (a['attr-is'] !== undefined) {
        const [attribute, ...rest] = a['attr-is'].split('=')

        await expect(target).toHaveAttribute(attribute, rest.join('='), options)
        checked.push(`attr ${attribute}`)
      }
      if (a['style-is'] !== undefined) {
        const [property, ...rest] = a['style-is'].split('=')

        await expect
          .poll(
            () =>
              target.evaluate(
                (element, property) => getComputedStyle(element).getPropertyValue(property),
                property,
              ),
            options,
          )
          .toBe(rest.join('='))

        checked.push(`style ${property}`)
      }
      if (a.enabled) {
        await expect(target).toBeEnabled(options)
        checked.push('enabled')
      }
      if (a.disabled) {
        await expect(target).toBeDisabled(options)
        checked.push('disabled')
      }
      if (a.state === 'hidden') {
        await expect(target).toBeHidden(options)
        checked.push('hidden')
      }
      if (a['in-viewport']) {
        await expect(target).toBeInViewport({ ...options, ratio: 0.99 })
        checked.push('in-viewport')
      }
      if (a.state === 'visible' || checked.length === 0) {
        await expect(target).toBeVisible(options)
        checked.push('visible')
      }

      return { checked }
    },
    async 'wait-audio'(a) {
      const pill = await observe()
      // Marks from earlier recordings stay in the page, so both marks must belong to the dictation that is recording now.
      let id = null

      await expect
        .poll(
          async () =>
            (id = await pill.evaluate(() => {
              const states = new Map()

              for (const session of Reflect.get(window, 'verifyLog').sessions)
                states.set(session.id, session.state)
              const recording = [...states].find(([, state]) => state === 'recording')?.[0]

              if (!recording) return null

              const marked = (kind) =>
                performance.getEntriesByName(`openyap:${kind}:${recording}`).length > 0

              return marked('media-start') && marked('audio-signal') ? recording : null
            })),
          { timeout: timeout(a) },
        )
        .not.toBeNull()

      return { audible: true, id }
    },
    async drag(a) {
      const pill = await page('pill')
      const box = await pill.locator('.capsule').boundingBox()

      if (!box) throw new Error('Pill capsule missing')

      const x = box.x + box.width / 2
      const y = box.y + box.height / 2

      await pill.mouse.move(x, y)
      await pill.mouse.down()
      await pill.mouse.move(x + Number(a.dx ?? 0), y + Number(a.dy ?? 0), { steps: 1 })
      await pill.mouse.up()

      return {}
    },
    async 'box-drag'(a) {
      const app = await page(a.window)
      let x = Number(a.x)
      let y = Number(a.y)

      if (a.x === undefined || a.y === undefined) {
        const target = locate(app, a)

        await target.scrollIntoViewIfNeeded()

        const bounds = await target.boundingBox()

        if (!bounds) throw new Error('Box drag target is missing')

        x = bounds.x + Number(a['offset-x'] ?? bounds.width / 2)
        y = bounds.y + Number(a['offset-y'] ?? bounds.height / 2)
      }

      const dx = Number(a.dx ?? 0)
      const dy = Number(a.dy ?? 0)
      const steps = Number(a.steps ?? 16)
      const hold = Number(a['hold-ms'] ?? 0)

      if (
        ![x, y, dx, dy, steps, hold].every(Number.isFinite) ||
        steps < 1 ||
        hold < 0 ||
        hold > 10000
      )
        throw new Error('Use finite coordinates, positive steps, and hold-ms between 0 and 10000')

      await app.mouse.move(x, y)
      await app.mouse.down()

      try {
        await app.mouse.move(x + dx, y + dy, { steps })
        if (hold) await wait(hold)
        if (a['over-path']) await commands.screenshot({ window: a.window, path: a['over-path'] })

        const selected = await app
          .locator('[role=option][aria-selected=true]')
          .evaluateAll((elements) => elements.map((element) => element.getAttribute('aria-label')))

        if (a['key-before-up']) await app.keyboard.press(a['key-before-up'])

        return {
          from: { x, y },
          to: { x: x + dx, y: y + dy },
          selected,
          ...(a['over-path'] ? { path: out(a['over-path']) } : {}),
        }
      } finally {
        await app.mouse.up()
      }
    },
    async 'drag-to'(a) {
      const app = await page(a.window)
      const source = locate(app, a)

      const destination = locate(
        app,
        Object.fromEntries(
          Object.entries(a)
            .filter(([key]) => key.startsWith('to-'))
            .map(([key, value]) => [key.slice(3), value]),
        ),
      )

      await source.scrollIntoViewIfNeeded()
      await destination.scrollIntoViewIfNeeded()

      const from = await source.boundingBox()
      const to = await destination.boundingBox()

      if (!from || !to) throw new Error('Drag source or destination is missing')

      const pressesSource = await source.evaluate(
        (element, [x, y]) => element.contains(document.elementFromPoint(x, y)),
        [from.x + from.width / 2, from.y + from.height / 2],
      )

      if (!pressesSource)
        throw new Error('The source is off screen once the destination is visible. Resize first')

      await app.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
      await app.mouse.down()

      try {
        await app.mouse.move(from.x + from.width / 2 + 8, from.y + from.height / 2, { steps: 4 })
        await app.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 16 })

        const over = await app
          .locator('[data-drop-target=true]')
          .evaluateAll((elements) => elements[0]?.getAttribute('aria-label') ?? null)

        if (a['over-path']) await commands.screenshot({ window: a.window, path: a['over-path'] })

        return { from, to, over, ...(a['over-path'] ? { path: out(a['over-path']) } : {}) }
      } finally {
        await app.mouse.up()
      }
    },
    async snapshot(a) {
      const targeted = ['section', 'group', 'role', 'label', 'testid', 'text', 'css'].some(
        (key) => a[key] !== undefined,
      )

      const text = await locate(await page(a.window), targeted ? a : { css: 'body' }).ariaSnapshot({
        timeout: timeout(a),
      })

      if (a.path) {
        await mkdir(dirname(out(a.path)), { recursive: true })
        await writeFile(out(a.path), `${text}\n`)
      }

      return { path: a.path ? out(a.path) : null, snapshot: text }
    },
    async 'pill-layout'(a) {
      const pill = await page('pill')

      if (a.motion) {
        if (!['reduce', 'no-preference'].includes(a.motion))
          throw new Error('Use --motion reduce or no-preference')

        await pill.emulateMedia({ reducedMotion: a.motion })
      }

      if (a.label)
        await pill.waitForFunction(
          (label) =>
            document.querySelector('.status-label')?.getAttribute('aria-label') === label &&
            document.querySelector('.capsule')?.getAttribute('data-presentation') === 'processing',
          a.label,
          { polling: 'raf', timeout: timeout(a) },
        )

      if (a.path)
        await pill.evaluate(() => {
          for (const animation of document.getAnimations())
            if (animation.effect?.getTiming().iterations !== Infinity) animation.finish()
        })

      const layout = await pill.locator('.capsule').evaluate((capsule) => {
        const box = capsule.getBoundingClientRect()
        const label = capsule.querySelector('.status-label')
        const working = capsule.querySelector('.working')

        const labelWidths = ['Transcribing', 'Cleaning up', 'Pasting'].map((text) => {
          const probe = document.createElement('span')

          probe.style.cssText = `position:absolute;visibility:hidden;display:inline-block;font:${getComputedStyle(capsule).font}`

          for (const letter of text) {
            const span = document.createElement('span')

            span.textContent = letter
            probe.append(span)
          }

          document.body.append(probe)

          const width = probe.getBoundingClientRect().width

          probe.remove()

          return { text, width }
        })

        const base = {
          labelWidths,
          animations: document
            .getAnimations()
            .filter((animation) => animation.playState === 'running')
            .map((animation) =>
              animation instanceof CSSAnimation
                ? animation.animationName
                : animation.constructor.name,
            ),
          letterDelays: [...capsule.querySelectorAll('.status-letter')].map(
            (letter) => getComputedStyle(letter).animationDelay,
          ),
          lettersVisible: [...capsule.querySelectorAll('.status-letter')].every(
            (letter) => getComputedStyle(letter).opacity === '1',
          ),
          presentation: capsule.getAttribute('data-presentation'),
          width: box.width,
          height: box.height,
          bottomGap: innerHeight - box.bottom,
          viewport: { width: innerWidth, height: innerHeight },
        }

        if (base.presentation !== 'processing' || !label || !working) return base

        const marker = document.createElement('span')

        marker.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline'
        marker.setAttribute('aria-hidden', 'true')
        label.append(marker)

        const baseline = marker.getBoundingClientRect().bottom
        const text = label.getBoundingClientRect()
        const dots = working.getBoundingClientRect()

        marker.remove()

        return {
          ...base,
          label: label.textContent,
          font: getComputedStyle(label).font,
          textWidth: text.width,
          leftMargin: text.left - box.left,
          rightMargin: box.right - dots.right,
          labelDotsGap: dots.left - text.right,
          baseline,
          dotsBottom: dots.bottom,
          baselineOffset: dots.bottom - baseline,
        }
      })

      if (a.path) {
        await mkdir(dirname(out(a.path)), { recursive: true })

        const cdp = await pill.context().newCDPSession(pill)
        const screenshot = await cdp.send('Page.captureScreenshot', { format: 'png' })

        await cdp.detach()
        await writeFile(out(a.path), Buffer.from(screenshot.data, 'base64'))
        await writeFile(out(`${a.path}.json`), `${JSON.stringify(layout, null, 2)}\n`)
        await commands.snapshot({ window: 'pill', path: `${a.path}.aria.txt` })
      }

      return { layout, path: a.path ? out(a.path) : null }
    },
    async resize(a) {
      const width = Number(a.width)
      const height = Number(a.height)

      if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1)
        throw new Error('Give positive integer --width and --height')

      return app.evaluate(
        ({ BrowserWindow }, { width, height }) => {
          const main = BrowserWindow.getAllWindows().find(
            (window) => window.getTitle() === 'OpenYap',
          )

          if (!main) throw new Error('Main window missing')

          main.setSize(width, height)

          return { bounds: main.getBounds(), minimum: main.getMinimumSize() }
        },
        { width, height },
      )
    },
    async 'loading-screenshot'(a) {
      if (!a.path) throw new Error('Give --path for the loading screenshot')

      const main = await page('main')
      const time = Date.now()

      await main.clock.install({ time })
      await main.clock.pauseAt(time + 1)

      try {
        await main.reload()
        await main.getByRole('status', { name: 'Loading history', exact: true }).waitFor()

        await main.evaluate(() => {
          for (const animation of document.getAnimations())
            if (animation.effect?.getComputedTiming().iterations !== Infinity) animation.finish()
        })

        await mkdir(dirname(out(a.path)), { recursive: true })

        const cdp = await main.context().newCDPSession(main)
        const screenshot = await cdp.send('Page.captureScreenshot', { format: 'png' })

        await cdp.detach()
        await writeFile(out(a.path), Buffer.from(screenshot.data, 'base64'))

        return {
          path: out(a.path),
          delay: 'renderer timers paused before the first history request',
        }
      } finally {
        await main.clock.resume()
      }
    },
    async shell() {
      const main = await page('main')

      await main.evaluate(async () => {
        await Promise.all(
          document
            .getAnimations()
            .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
            .map((animation) => animation.finished.catch(() => {})),
        )
      })

      return main.evaluate(() => {
        const shell = document.querySelector('[data-slot="sidebar-wrapper"]')
        const card = document.querySelector('[data-slot="sidebar-inset"]')
        const nav = document.querySelector('[aria-label="Main"]')
        const active = document.querySelector('.shell-page:not([hidden])')

        const bounds = (element) => {
          if (!element) return null

          const { x, y, width, height } = element.getBoundingClientRect()

          return {
            x,
            y,
            width,
            height,
            scrollWidth: element.scrollWidth,
            clientWidth: element.clientWidth,
          }
        }

        return {
          theme: document.documentElement.dataset.theme,
          pinned: shell?.getAttribute('data-pinned'),
          peek: shell?.getAttribute('data-peek'),
          title: document.querySelector('h1')?.textContent,
          headingCount: document.querySelectorAll('h1').length,
          focused:
            document.activeElement?.getAttribute('aria-label') ??
            document.activeElement?.textContent,
          card: bounds(card),
          nav: bounds(nav),
          page: bounds(active),
          bars: [...document.querySelectorAll('[data-slot="chart-bar"]')].map((bar) => ({
            opacity: getComputedStyle(bar).opacity,
            hovered: bar.matches(':hover'),
          })),
        }
      })
    },
    async screenshot(a) {
      if (!a.path) throw new Error('--path is required')

      await mkdir(dirname(out(a.path)), { recursive: true })

      await (
        await page(a.window)
      ).screenshot({ path: out(a.path), fullPage: Boolean(a['full-page']), animations: 'disabled' })

      return { path: out(a.path) }
    },
    async reload(a) {
      const target = await page(a.window)

      await target.reload()
      if ((a.window ?? 'settings') === 'pill') await observe()

      return {}
    },
    async sessions(a) {
      const pill = await observe()
      const read = () => pill.evaluate(() => Reflect.get(window, 'verifyLog'))

      if (a['wait-state']) {
        await expect
          .poll(
            async () =>
              (await read()).sessions.filter((item) => item.state === a['wait-state']).length,
            { timeout: timeout(a) },
          )
          .toBeGreaterThanOrEqual(Number(a.count ?? 1))
      }

      return read()
    },
    async requests() {
      return {
        providerUrl: provider.url,
        requests: provider.requests
          .filter((request) => !request.headers['x-openyap-verify'])
          .map((request) => ({
            method: request.method,
            path: request.path,
            bytes: request.body.length,
            authorization: request.headers.authorization
              ? `…${String(request.headers.authorization).slice(-4)}`
              : null,
          })),
      }
    },
    async files() {
      const all = await tree(userData)

      const mine = all.filter((file) =>
        /^(settings.*\.json|secrets\.json|recordings\/|logs\/)/.test(file.path),
      )

      return { userData, files: mine, otherFiles: all.length - mine.length }
    },
    async settings() {
      return {
        path: join(userData, 'settings.json'),
        settings: JSON.parse(
          await readFile(join(userData, 'settings.json'), 'utf8').catch(() => 'null'),
        ),
      }
    },
    async 'grep-data'(a) {
      if (!a.text) throw new Error('--text is required')

      const needle = Buffer.from(a.text)
      const matches = []

      for (const file of await tree(userData)) {
        const contents = await readFile(join(userData, file.path)).catch(() => null)

        if (contents?.includes(needle)) matches.push(file.path)
      }

      return { matches }
    },
    async windows() {
      return {
        windows: await app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows().map((window) => ({
            title: window.getTitle(),
            visible: window.isVisible(),
            focused: window.isFocused(),
            bounds: window.getBounds(),
          })),
        ),
      }
    },
    // The clipboard belongs to the person using this Mac. Report a fingerprint, never the contents, and never write to it.
    async clipboard(a) {
      const text = await app.evaluate(({ clipboard }) => clipboard.readText())
      const reply = { length: text.length, sha256: createHash('sha256').update(text).digest('hex') }

      return a.equals === undefined ? reply : { ...reply, equals: text === a.equals }
    },
    // Stands in for the user closing the Settings window, clicking the Dock icon, and granting or revoking Accessibility in System Settings.
    async 'close-window'(a) {
      const title = titles[a.window ?? 'settings']

      await app.evaluate(({ BrowserWindow }, title) => {
        const window = BrowserWindow.getAllWindows().find((window) => window.getTitle() === title)

        if (!window) return

        return new Promise((resolve) => {
          setTimeout(resolve, 5000)
          window.once('closed', resolve)
          window.once('hide', resolve)
          window.close()
        })
      }, title)

      return {}
    },
    async activate() {
      await app.evaluate(({ app }) => {
        app.emit('activate')
      })

      return {}
    },
    async 'set-update'(a) {
      const { updateStateSchema } = await import('../../../../src/shared/update.ts')
      const state = updateStateSchema.parse(JSON.parse(await readFile(a.file, 'utf8')))

      // Stands in for the updater: the window shows this state, and its buttons move it on.
      await app.evaluate(({ BrowserWindow, ipcMain }, initial) => {
        let state = initial

        const send = (next) => {
          state = next

          BrowserWindow.getAllWindows()
            .find((window) => window.getTitle() === 'OpenYap')
            ?.webContents.send('openyap:app:update', next)
        }

        for (const name of ['getUpdate', 'checkForUpdate', 'installUpdate'])
          ipcMain.removeHandler(`openyap:app:${name}`)

        ipcMain.handle('openyap:app:getUpdate', () => ({
          ok: true,
          value: { state, version: '0.1.0' },
        }))

        ipcMain.handle('openyap:app:checkForUpdate', () => {
          send({ kind: 'checking' })

          return { ok: true, value: undefined }
        })

        ipcMain.handle('openyap:app:installUpdate', () => {
          if ('release' in state)
            send({ kind: 'downloading', release: state.release, received: 0, total: 0 })

          return { ok: true, value: undefined }
        })

        send(initial)
      }, state)

      return { state }
    },
    async 'set-microphone'(a) {
      if (!['not-determined', 'granted', 'denied', 'restricted'].includes(a.value))
        throw new Error('--value must be not-determined, granted, denied or restricted')

      await app.evaluate((_electron, value) => {
        process.env.OPENYAP_MICROPHONE = value
      }, a.value)

      return {}
    },
    async 'set-accessibility'(a) {
      if (!['granted', 'denied'].includes(a.value))
        throw new Error('--value must be granted or denied')

      await app.evaluate((_electron, value) => {
        process.env.OPENYAP_ACCESSIBILITY = value
      }, a.value)

      return {}
    },
    // Saves over IPC, as tests/e2e/provider-helpers.ts does, against the daemon's fake provider.
    async 'configure-models'(a) {
      const main = await page('main')
      const key = a.key ?? 'verify-fixture-key-4321'
      const roles = String(a.roles ?? 'Transcription,Cleanup').split(',')

      await main.evaluate(
        async ({ key, roles, baseUrl }) => {
          const value = (reply) => {
            if (!reply.ok) throw new Error(reply.error)

            return reply.value
          }

          const provider = 'openai-compatible'
          const name = `Verify ${key.slice(-4)}`
          const { keys } = value(await window.openyapApp.getSettings())

          const { ref } =
            keys.find((stored) => stored.name === name) ??
            value(await window.openyapApp.addKey({ name, key, provider, baseUrl }))

          for (const role of roles)
            value(
              await window.openyapApp.saveModelConfig({
                role: role.toLowerCase(),
                config: {
                  provider,
                  baseUrl,
                  keyRef: ref,
                  model: role === 'Transcription' ? 'whisper-1' : 'cleanup-model',
                },
              }),
            )
        },
        { key, roles, baseUrl: provider.url },
      )

      await main.reload()
      await expect(main.getByRole('navigation', { name: 'Main' })).toBeVisible()

      return { roles, key, providerUrl: provider.url }
    },
  }

  async function startApp() {
    app = await _electron.launch({
      cwd: repo,
      env,
      args: [
        '.',
        `--user-data-dir=${userData}`,
        '--mute-audio',
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
      ],
    })

    if ((await app.evaluate(({ app }) => app.getPath('userData'))) !== userData)
      throw new Error('App data isolation failed')

    state.appPid = app.process().pid

    await app.evaluate(({ Tray }) => {
      const set = Tray.prototype.setContextMenu

      Tray.prototype.setContextMenu = function (menu) {
        Reflect.set(globalThis, 'verifyTrayMenu', menu)

        return set.call(this, menu)
      }
    })

    await page('settings')
    await observe()
    // Ready means the Settings renderer answered: either onboarding or the Settings heading is on screen.
    await expect((await page('settings')).locator('main')).toBeVisible()
  }

  async function shutdown(reason) {
    if (stopping) return

    stopping = true

    const summary = { reason }

    try {
      if (app && alive(app.process().pid)) {
        summary.final = {
          sessions: await commands.sessions({}).catch((error) => String(error)),
          requests: (await commands.requests()).requests,
          files: (await commands.files()).files,
        }

        await app.close()
      }
    } catch (error) {
      summary.error = String(error)
    } finally {
      await provider.close().catch(() => {})
      await rm(userData, { recursive: true, force: true })
      await rm(statePath(name), { force: true })
      await writeFile(join(artifacts, 'final-state.json'), JSON.stringify(summary, null, 2))
      await log({ command: 'stop', result: { reason } })
    }

    return summary
  }

  const state = {
    name,
    run,
    daemonPid: process.pid,
    token,
    userData,
    artifacts,
    providerUrl: provider.url,
    options,
    head: options.head,
    ready: false,
  }

  try {
    state.builtAt = (await buildInfo()).built

    await startApp()
  } catch (error) {
    await shutdown(`launch failed: ${error}`)

    await writeFile(
      statePath(name),
      JSON.stringify({ ...state, failed: String(error?.stack ?? error) }),
    )

    process.exit(1)
  }

  const server = createServer(async (request, response) => {
    const chunks = []

    for await (const chunk of request) chunks.push(chunk)
    response.setHeader('Content-Type', 'application/json')

    let body

    try {
      const { command, args, token: given } = JSON.parse(Buffer.concat(chunks).toString('utf8'))

      if (given !== token) throw new Error('Bad token')
      if (command === 'stop') {
        body = { ok: true, ...(await shutdown('stop command')), artifacts }
        response.end(JSON.stringify(body), () => process.exit(0))

        return
      }
      if (!Object.hasOwn(commands, command)) throw new Error(`Unknown command: ${command}`)

      const result = await commands[command](args)

      body = { ok: true, ...result }
      await log({ command, args, result: body })
    } catch (error) {
      body = { ok: false, error: stripVTControlCharacters(String(error?.message ?? error)) }
      await log({ command: 'error', result: body }).catch(() => {})
    }

    response.end(JSON.stringify(body))
  })

  await new Promise((done) => {
    server.listen(0, '127.0.0.1', done)
  })

  state.port = server.address().port
  state.ready = true
  await writeFile(statePath(name), JSON.stringify(state, null, 2))
  await log({ command: 'launch', result: { run, userData, providerUrl: provider.url, options } })
  for (const signal of ['SIGTERM', 'SIGINT'])
    process.on(signal, () => {
      void shutdown(signal).then(() => process.exit(0))
    })
}

// ---------------------------------------------------------------- client

const usage = `control-openyap <command> [--instance default] [flags]

  Every command prints JSON with "ok" and exits 1 when ok is false.
  Pass the same --instance to every command of a run. Two instances can run at once.

  launch   [--visible] [--accessibility granted|denied] [--microphone not-determined|granted|denied|restricted]
           [--provider-delay ms] [--model-count 2-1000] [--raw-text t] [--final-text t] [--transcription-error msg] [--cleanup-error msg]
           --visible shows the windows and lets them take focus. Permissions default to granted.
           --real-platform uses the Swift helper: real notch measurements, real paste and global hotkeys.
           The fake provider returns "hello open yap" and "Hello OpenYap." by default. An error flag makes
           that call fail with HTTP 400. --provider-delay delays every provider POST.
  provider [--transcription-error msg] [--cleanup-error msg] [--raw-text t] [--final-text t] [--clear]
           change the running fake provider. --clear removes the errors and keeps the text
  doctor   read-only health report, exit 1 when the instance is not worth driving
  restart  close and relaunch Electron with the same isolated user data and fake provider.
  stop     write final-state.json, close the app, delete the user-data directory, keep the artifacts.
           forced: true means the daemon died or hung: final-state.json may be missing or incomplete
  help     print this text

  Target flags: --window main|settings|pill (settings is main, the default), --section <aria-label>, --group <name>,
                then one of --role <role> [--name <name>] | --label <label> | --testid <id> | --text <text> | --css <selector>
                --name and --text match exactly unless you add --loose. --label always matches exactly.
                --timeout ms (default 10000) applies to every command that waits for an element.
  click | hover   [--force]   click also takes [--button left|right --click-count n] [--observe-css selector --samples n --path file.json]
                  --observe-css clicks, then samples the matching elements as measure does
  hover --x px --y px   move the pointer to a point of --window instead of a target. A point outside it leaves every element
  scroll          --dx px --dy px   wheel at the pointer in the selected window
  fill            --value <text>
  select          --value <option value> | --option-label <label>
  press | keydown | keyup   --key <Playwright key>, sent to --window
  text | count | value | attr --attr <name>
  measure [target] [--samples n --path file.json]   sample read-only geometry and animations every 16 ms;
                  connected: false in a frame proves the element unmounted
  media --motion reduce|no-preference   emulate the system reduced-motion preference
  style --prop <CSS property> | rect   read computed styles, or bounds, scroll sizes and viewport, of every match
  wait            [--state visible|hidden] [--count n] [--has-text t] [--text-is t] [--value-is t] [--attr-is name=value] [--style-is property=value] [--enabled] [--disabled] [--in-viewport] [--timeout ms]
                  --in-viewport passes at 99% inside the window. A smooth scroll can still be moving; when that matters,
                  read rect twice and compare. Wait instead of sleeping
  wait-audio      the pill recorder has an audible fake-microphone signal
  drag            --dx <px> --dy <px>   drag the pill capsule
  drag-to         [target] --to-role <role> --to-name <name> [--over-path file.png]
  box-drag        --x N --y N (or [target] --offset-x N --offset-y N) --dx N --dy N
                  [--steps 16] [--hold-ms N] [--over-path file.png] [--key-before-up Escape]
                  drag inside the app with intermediate pointer moves; prefix destination target flags with --to-
                  --over-path captures the held drag before release, including the highlighted section
  shell                              inspect shell bounds, theme, sidebar and chart hover
  resize --width px --height px       resize only this isolated main window, honoring its minimum
  loading-screenshot --path file.png  reload with renderer timers paused, capture real History skeletons, resume
  configure-models [--roles Transcription,Cleanup] [--key <fixture key>]   saves a key and models over IPC, pointed at the fake provider, then reloads the main window
  sessions        [--wait-state delivered] [--count n] [--timeout ms]      session states the pill received, with rawText, finalText, target and notices.
                  --count counts every session in that state since launch
  requests        requests the fake provider received, with body size and the key's last four characters
  files           settings.json, secrets.json, recordings/ and logs/ in the user-data directory
  settings        settings.json, or null before the first save
  grep-data       --text t   user-data files that contain the byte string
  windows         title, visibility, focus and bounds of each window
  clipboard       [--equals t]   length and SHA-256 of the system clipboard text, never the text itself. ok stays true when equals is false
  app-menu        [--id about]   read the application menu or click About OpenYap
  tray            [--id toggle|analytics|history|dictionary|settings|about|quit]   read or click the captured tray menu. Start and cancel a pill
                  recording first so the driver captures a menu. About OpenYap opens the About page
  snapshot        [target] [--path file]   ARIA snapshot
  screenshot      --path file [--full-page]
                  Every --path is relative to the run's artifact folder
  pill-layout     [--label text] [--path file.png] [--motion reduce|no-preference]   capsule dimensions, margins, dot baseline
  reload          [--window]
  close-window    [--window]   the user closing that window. Closing main destroys it, or hides it while a page holds unsaved work
  activate        the user clicking the Dock icon
  set-accessibility --value granted|denied, set-microphone --value not-determined|granted|denied|restricted
                  the user changing the grant in System Settings
  set-update      --file <UpdateState JSON>   stand-in updater. It never contacts a release feed
`

async function send(name, command, args, limit) {
  const state = await readState(name)

  if (!state?.ready) throw new Error(`No ready instance named "${name}". Run launch first.`)
  if (!alive(state.daemonPid))
    throw new Error(
      `Instance "${name}" is dead (daemon pid ${state.daemonPid} is gone). Run stop to clear it, then launch.`,
    )

  const response = await fetch(`http://127.0.0.1:${state.port}/`, {
    method: 'POST',
    body: JSON.stringify({ command, args, token: state.token }),
    signal: limit ? AbortSignal.timeout(limit) : undefined,
  })

  return response.json()
}

async function launch(name, args) {
  const existing = await readState(name)

  if (existing && alive(existing.daemonPid))
    throw new Error(
      `Instance "${name}" is already running (daemon pid ${existing.daemonPid}). Drive it, stop it, or pick another --instance.`,
    )
  if (existing)
    throw new Error(
      `A dead instance named "${name}" left state behind. Run stop --instance ${name} first.`,
    )

  const build = await buildInfo()

  if (!build.exists)
    throw new Error('No build in out/. Run: pnpm install --frozen-lockfile && pnpm build')
  if (build.stale)
    throw new Error('out/ is older than src/ or native/macos-helper/. Run: pnpm build')

  const head =
    (await exec('git', ['-C', repo, 'rev-parse', '--short', 'HEAD'])).stdout.trim() +
    ((await exec('git', ['-C', repo, 'status', '--porcelain', '--', 'src', 'native'])).stdout.trim()
      ? '+dirty'
      : '')

  const provider = {}

  if (args['model-count']) {
    const count = Number(args['model-count'])

    if (!Number.isInteger(count) || count < 2 || count > 1000)
      throw new Error('Use --model-count between 2 and 1000')

    provider.models = [
      { id: 'whisper-1' },
      { id: 'cleanup-model', name: 'Cleanup' },
      ...Array.from({ length: count - 2 }, (_, index) => ({ id: `whisper-fixture-${index}` })),
    ]
  }

  if (args['provider-delay']) provider.delay = Number(args['provider-delay'])

  for (const [flag, option] of [
    ['raw-text', 'rawText'],
    ['final-text', 'finalText'],
    ['transcription-error', 'transcriptionError'],
    ['cleanup-error', 'cleanupError'],
  ])
    if (args[flag] !== undefined) provider[option] = args[flag]
  const options = {
    visible: Boolean(args.visible),
    realPlatform: Boolean(args['real-platform']),
    accessibility: args.accessibility ?? 'granted',
    microphone: args.microphone ?? 'granted',
    provider,
    head,
  }

  await mkdir(stateDir, { recursive: true })

  const logPath = join(stateDir, `${name}.daemon.log`)
  const logFile = openSync(logPath, 'w')

  const child = spawn(process.execPath, [script, '__daemon', name, JSON.stringify(options)], {
    cwd: repo,
    detached: true,
    stdio: ['ignore', logFile, logFile],
  })

  child.unref()
  closeSync(logFile)

  const deadline = Date.now() + 60_000

  for (;;) {
    const state = await readState(name)

    if (state?.ready)
      return {
        ok: true,
        name,
        run: state.run,
        appPid: state.appPid,
        daemonPid: state.daemonPid,
        userData: state.userData,
        providerUrl: state.providerUrl,
        artifacts: state.artifacts,
        head,
      }
    if (state?.failed) {
      await rm(statePath(name), { force: true })
      throw new Error(`Launch failed: ${state.failed}`)
    }
    if (!alive(child.pid) || Date.now() > deadline) {
      if (alive(child.pid)) process.kill(child.pid, 'SIGTERM')

      throw new Error(
        `Daemon did not become ready. Log: ${logPath}\n${await readFile(logPath, 'utf8').catch(() => '')}`,
      )
    }

    await wait(150)
  }
}

async function stop(name) {
  const state = await readState(name)

  if (!state) return { ok: true, note: `No instance named "${name}".` }
  if (alive(state.daemonPid) && state.ready) {
    // A daemon that accepts the request and never answers must not block the forced cleanup below.
    const reply = await send(name, 'stop', {}, 15_000).catch((error) => ({
      ok: false,
      error: String(error),
    }))

    for (let tries = 0; tries < 50 && alive(state.daemonPid); tries++) await wait(100)
    if (reply.ok && !alive(state.daemonPid)) return reply
  }

  // The daemon is gone or stuck. Kill only the pids this run recorded, and only when their command line still names this run.
  const killed = []

  for (const [pid, marker] of [
    [state.daemonPid, `__daemon ${name}`],
    [state.appPid, state.userData],
  ]) {
    if (!pid || !alive(pid)) continue

    const command = (
      await exec('ps', ['-p', String(pid), '-o', 'command=']).catch(() => ({ stdout: '' }))
    ).stdout

    if (command.includes(marker)) {
      process.kill(pid, 'SIGTERM')
      killed.push(pid)
    }
  }

  await wait(500)
  if (state.userData?.includes('openyap-verify-'))
    await rm(state.userData, { recursive: true, force: true })

  await rm(statePath(name), { force: true })

  return { ok: true, forced: true, killed, artifacts: state.artifacts }
}

async function main() {
  const [command, ...rest] = process.argv.slice(2)

  if (command === '__daemon') {
    await daemon(rest[0], JSON.parse(rest[1]))

    return
  }
  if (!command || command === 'help' || command === '--help') {
    process.stdout.write(usage)

    return
  }

  const { instance: name = 'default', ...args } = parse(rest)
  let result

  if (command === 'launch') result = await launch(name, args)
  else if (command === 'stop') result = await stop(name)
  else result = await send(name, command, args)

  console.log(JSON.stringify(result, null, 2))
  if (!result.ok) process.exitCode = 1
}

main().catch((error) => {
  console.log(JSON.stringify({ ok: false, error: String(error?.message ?? error) }, null, 2))
  process.exitCode = 1
})
