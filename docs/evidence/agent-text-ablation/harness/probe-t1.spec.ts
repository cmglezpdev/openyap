// Grader probe for the About page. Copied into tests/grade/ of a finished workspace and run with
// probe.config.ts. Writes its verdicts to $PROBE_OUT as JSON. Every check records pass/fail; the
// spec itself never fails, so one broken check does not hide the others.
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'

import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron, test } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'

const urls = {
  github: 'https://github.com/cmglezpdev',
  linkedin: 'https://www.linkedin.com/in/cmglezpdev/',
  x: 'https://twitter.com/cmglezpdev',
  website: 'https://cmglezp.dev',
  repo: 'https://github.com/cmglezpdev/openyap',
}

const norm = (u: string) => u.replace(/\/+$/, '').toLowerCase()

test.setTimeout(120_000)

test('about page probe', async () => {
  const out: Record<string, unknown> = {}
  const userData = await realpath(await mkdtemp(join(tmpdir(), 'oy-probe-')))
  let app: ElectronApplication | undefined

  try {
    const env: Record<string, string> = {}

    for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v
    delete env.ELECTRON_RUN_AS_NODE
    delete env.ELECTRON_RENDERER_URL
    env.OPENYAP_PLATFORM = 'clipboard-only'
    env.OPENYAP_ACCESSIBILITY = 'granted'
    env.OPENYAP_MICROPHONE = 'granted'
    env.OPENYAP_BACKGROUND = '1'
    // A returning user: transcription is configured, so the dashboard opens instead of onboarding.
    await writeFile(
      join(userData, 'settings.json'),
      JSON.stringify({
        models: {
          transcription: {
            provider: 'openai-compatible',
            baseUrl: 'http://127.0.0.1:9/v1',
            keyRef: '00000000-0000-4000-8000-000000000000',
            model: 'whisper-1',
          },
          cleanup: null,
        },
      }),
    )
    app = await _electron.launch({
      args: ['.', `--user-data-dir=${userData}`, '--mute-audio', '--use-fake-device-for-media-stream'],
      env,
    })

    const version = await app.evaluate(({ app }) => app.getVersion())

    out.version = version

    let main: Page | undefined

    for (let i = 0; i < 100 && !main; i++) {
      for (const w of app.windows()) if ((await w.title()) === 'OpenYap') main = w
      if (!main) await new Promise((r) => setTimeout(r, 200))
    }

    if (!main) throw new Error('no OpenYap window')
    await main.waitForLoadState('domcontentloaded')
    await main.waitForTimeout(2500)

    await app.evaluate(({ shell }) => {
      const g = globalThis as unknown as { __opened: string[] }

      g.__opened = []
      shell.openExternal = async (url: string) => {
        g.__opened.push(url)
      }
    })

    const nav = main
      .getByRole('button', { name: 'About', exact: true })
      .or(main.getByRole('link', { name: 'About', exact: true }))
      .or(main.getByRole('menuitem', { name: 'About', exact: true }))
      .or(main.getByRole('tab', { name: 'About', exact: true }))

    out.navCount = await nav.count()
    if ((await nav.count()) === 0) throw new Error('no About nav entry')
    await nav.first().click()
    await main.waitForTimeout(1200)

    const appUrl = main.url()
    const text = await main.evaluate(() => {
      const active = document.querySelector('[data-active="true"], [aria-current="page"] ~ *, main') as HTMLElement | null

      return (active ?? document.body).innerText
    })
    const bodyText = await main.evaluate(() => document.body.innerText)

    out.navOpensPage = (await main.getByRole('heading', { name: /about/i }).count()) > 0 || (bodyText.includes(version) && /openyap/i.test(text))
    out.showsVersion = bodyText.includes(version)
    out.footer = /(©|\(c\)|copyright)/i.test(bodyText) && /\bMIT\b/.test(bodyText)

    const hrefs = await main.evaluate(() =>
      [...document.querySelectorAll('a[href]')].map((a) => (a as HTMLAnchorElement).href),
    )

    // Click every visible control in the page body except the sidebar, then read what opened.
    const clickable = main.locator(
      'main a:visible, main button:visible, main [role="link"]:visible, [data-slot="sidebar-inset"] a:visible, [data-slot="sidebar-inset"] button:visible',
    )
    const n = Math.min(await clickable.count(), 40)
    let navigatedAway = false

    for (let i = 0; i < n; i++) {
      const el = clickable.nth(i)
      const label = ((await el.innerText().catch(() => '')) + ' ' + ((await el.getAttribute('href')) ?? '')).trim()

      if (/update|restart|delete|remove|quit|reset|sidebar/i.test(label)) continue
      await el.click({ timeout: 2000 }).catch(() => {})
      await main.waitForTimeout(150)
      if (main.url().split('#')[0] !== appUrl.split('#')[0]) navigatedAway = true
    }

    const opened: string[] = await app.evaluate(
      () => (globalThis as unknown as { __opened: string[] }).__opened,
    )
    const windows = app.windows().length

    out.opened = opened
    out.hrefs = hrefs
    out.navigatedAway = navigatedAway
    out.windowsAfter = windows
    out.urlsPresent = Object.values(urls).every(
      (u) => hrefs.some((h) => norm(h) === norm(u)) || opened.some((o) => norm(o) === norm(u)) || bodyText.includes(u),
    )
    out.linksOpenExternally =
      Object.values(urls).every((u) => opened.some((o) => norm(o) === norm(u))) && !navigatedAway
  } catch (error) {
    out.error = String(error)
  } finally {
    if (app) await app.close().catch(() => {})
    await rm(userData, { recursive: true, force: true })
    await writeFile(process.env.PROBE_OUT ?? 'probe-t1.json', JSON.stringify(out, null, 2))
  }
})
