import { shell, systemPreferences } from 'electron'
import { afterEach, expect, test, vi } from 'vitest'
import { getMicrophone, requestMicrophone } from './macos'

vi.mock('electron', () => ({
  app: { isPackaged: true },
  shell: { openExternal: vi.fn(async () => {}) },
  systemPreferences: {
    getMediaAccessStatus: vi.fn(() => 'unknown'),
    askForMediaAccess: vi.fn(async () => true),
  },
}))

const platform = process.platform

afterEach(() => {
  Object.defineProperty(process, 'platform', { value: platform })
  vi.mocked(systemPreferences.getMediaAccessStatus).mockReset().mockReturnValue('unknown')
  vi.clearAllMocks()
})

test('an unknown microphone status asks macOS for access', async () => {
  Object.defineProperty(process, 'platform', { value: 'darwin' })

  expect(getMicrophone()).toBe('not-determined')
  await expect(requestMicrophone()).resolves.toBe(true)
  expect(systemPreferences.askForMediaAccess).toHaveBeenCalledWith('microphone')
})

test('a restricted microphone does not open System Settings', async () => {
  Object.defineProperty(process, 'platform', { value: 'darwin' })
  vi.mocked(systemPreferences.getMediaAccessStatus).mockReturnValue('restricted')

  expect(getMicrophone()).toBe('restricted')
  await expect(requestMicrophone()).resolves.toBe(false)
  expect(shell.openExternal).not.toHaveBeenCalled()
})
