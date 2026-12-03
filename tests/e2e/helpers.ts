import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron, expect } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'

export async function temporaryUserData(): Promise<string> {
  return realpath(await mkdtemp(join(tmpdir(), 'openyap-e2e-')))
}

export async function launch(
  userData: string,
  fakeMicrophone = true,
  fakeUi = true,
  extraArgs: string[] = [],
  platformEnv: Record<string, string> = {},
  openMain = true,
): Promise<ElectronApplication> {
  const env: Record<string, string> = {}

  for (const [key, value] of Object.entries(process.env)) if (value !== undefined) env[key] = value
  delete env.ELECTRON_RUN_AS_NODE
  delete env.ELECTRON_RENDERER_URL
  delete env.OPENYAP_PERF
  delete env.OPENYAP_GATEWAY_KEY
  env.OPENYAP_PLATFORM = 'clipboard-only'
  env.OPENYAP_ACCESSIBILITY = 'granted'
  Object.assign(env, platformEnv)
  if (process.env.OPENYAP_E2E_VISIBLE === '1') delete env.OPENYAP_BACKGROUND
  else env.OPENYAP_BACKGROUND = '1'

  const app = await _electron.launch({
    args: [
      '.',
      `--user-data-dir=${userData}`,
      '--mute-audio',
      ...(fakeMicrophone ? ['--use-fake-device-for-media-stream'] : []),
      ...(fakeUi ? ['--use-fake-ui-for-media-stream'] : []),
      ...extraArgs,
    ],
    env,
  })

  try {
    expect(await app.evaluate(({ app }) => app.getPath('userData'))).toBe(userData)
    if (openMain) await openMainWindow(app)
  } catch (error) {
    await app.close()
    throw error
  }

  return app
}

// OpenYap starts with only the pill. Activating the app, as relaunching it from Finder does, opens the main window.
// Activation is repeated until startup has registered its handler, and it only shows a window that already exists.
export async function openMainWindow(app: ElectronApplication): Promise<void> {
  await expect
    .poll(() =>
      app.evaluate(({ app, BrowserWindow }) => {
        app.emit('activate')

        return BrowserWindow.getAllWindows().some((window) => window.getTitle() === 'OpenYap')
      }),
    )
    .toBe(true)
}

export async function windowByTitle(app: ElectronApplication, title: string): Promise<Page> {
  await expect
    .poll(async () => Promise.all(app.windows().map((window) => window.title())))
    .toContain(title)

  const windows = await Promise.all(
    app.windows().map(async (window) => ({ window, title: await window.title() })),
  )

  const found = windows.find((item) => item.title === title)

  if (!found) throw new Error(`Window missing: ${title}`)

  await found.window.waitForLoadState('domcontentloaded')

  return found.window
}

export async function cleanup(
  app: ElectronApplication | undefined,
  userData: string,
): Promise<void> {
  if (app) await app.close()

  await rm(userData, { recursive: true, force: true })
}

export async function observe(pill: Page): Promise<void> {
  await pill.evaluate(() => {
    const observations: { id: string; state: string; at: number }[] = []
    const clicks: number[] = []

    Object.assign(window, { observations, clicks })

    window.addEventListener(
      'pointerup',
      () => {
        clicks.push(performance.now())
      },
      true,
    )

    window.openyap.onSessions((sessions) => {
      for (const session of sessions)
        observations.push({ id: session.id, state: session.state, at: performance.now() })
    })
  })
}

async function recordingMarked(pill: Page, mark: 'media-start' | 'audio-signal'): Promise<void> {
  await expect
    .poll(() =>
      pill.evaluate((mark) => {
        const id = document
          .querySelector('[data-session-id][data-state="recording"]')
          ?.getAttribute('data-session-id')

        return Boolean(id && performance.getEntriesByName(`openyap:${mark}:${id}`).length)
      }, mark),
    )
    .toBe(true)
}

export async function audioStarted(pill: Page): Promise<void> {
  await recordingMarked(pill, 'media-start')
}

export async function audioAudible(pill: Page): Promise<void> {
  await recordingMarked(pill, 'audio-signal')
}
