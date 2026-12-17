import { afterEach, expect, test, vi } from 'vitest'

const electron = vi.hoisted(() => ({
  app: { isPackaged: false, exit: vi.fn() },
  dialog: { showErrorBox: vi.fn() },
}))

vi.mock('electron', () => electron)

import { failStartup } from './startup-failure'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  electron.app.exit.mockClear()
  electron.dialog.showErrorBox.mockClear()
})

test('shows the reason in an error box and exits with a failure code', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})

  failStartup(new Error('ENOSPC: no space left on device'))

  expect(electron.dialog.showErrorBox).toHaveBeenCalledWith(
    "OpenYap can't start",
    'ENOSPC: no space left on device',
  )

  expect(electron.app.exit).toHaveBeenCalledWith(1)
})

test('exits without a dialog in a hidden run', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubEnv('OPENYAP_BACKGROUND', '1')

  failStartup(new Error('boom'))

  expect(electron.dialog.showErrorBox).not.toHaveBeenCalled()

  expect(electron.app.exit).toHaveBeenCalledWith(1)
})
