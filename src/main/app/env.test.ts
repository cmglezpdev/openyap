import { afterEach, expect, test, vi } from 'vitest'

const electron = vi.hoisted(() => ({ app: { isPackaged: false } }))

vi.mock('electron', () => electron)

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.resetModules()
  electron.app.isPackaged = false
})

test('a bad value quits at startup and names every bad variable', async () => {
  vi.stubEnv('OPENYAP_PLATFORM', 'bogus-mode')
  vi.stubEnv('OPENYAP_BACKGROUND', 'yes')
  vi.stubEnv('OPENYAP_PERF', '1')
  vi.stubEnv('OPENYAP_CONFIG_DIR', '.openyap-dev')

  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never)

  await import('./env')

  expect(exit).toHaveBeenCalledWith(1)

  expect(error.mock.calls[0]?.[0]).toMatch(
    /OPENYAP_CONFIG_DIR must be an absolute path\nOPENYAP_BACKGROUND must be 1\nOPENYAP_PLATFORM must be clipboard-only$/,
  )
})

test('an empty value counts as unset', async () => {
  vi.stubEnv('OPENYAP_PLATFORM', '')

  const { env } = await import('./env')

  expect(env.OPENYAP_PLATFORM).toBeUndefined()
})

test('a packaged app ignores the dev and test overrides, even bad ones', async () => {
  electron.app.isPackaged = true
  vi.stubEnv('OPENYAP_PLATFORM', 'bogus-mode')
  vi.stubEnv('OPENYAP_MICROPHONE', 'granted')
  vi.stubEnv('ELECTRON_RENDERER_URL', 'http://localhost:5173')
  vi.stubEnv('OPENYAP_BACKGROUND', '1')
  vi.stubEnv('OPENYAP_CONFIG_DIR', 'relative/path')

  const { env } = await import('./env')

  expect(env).toMatchObject({
    OPENYAP_CONFIG_DIR: undefined,
    OPENYAP_PLATFORM: undefined,
    OPENYAP_MICROPHONE: undefined,
    ELECTRON_RENDERER_URL: undefined,
    OPENYAP_BACKGROUND: '1',
  })
})
