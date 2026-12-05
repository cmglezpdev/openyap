import { afterEach, expect, test, vi } from 'vitest'
import { getMicrophone } from './macos'
import { createPlatform } from './select'

vi.mock('electron', () => ({
  app: { isPackaged: false, getAppPath: () => '/nonexistent' },
  clipboard: { writeText: vi.fn(async () => {}) },
  shell: { openExternal: vi.fn(async () => {}) },
  systemPreferences: {
    getMediaAccessStatus: vi.fn(() => 'unknown'),
    isTrustedAccessibilityClient: vi.fn(() => false),
  },
}))

const saved = { ...process.env }

afterEach(() => {
  process.env = { ...saved }
})

// tests/e2e/onboarding.spec.ts and the verify-openyap driver change these in a running app,
// so every read must see the current value, not the one at startup.
test('the test-only permission overrides follow changes after launch', () => {
  process.env.OPENYAP_PLATFORM = 'clipboard-only'
  process.env.OPENYAP_ACCESSIBILITY = 'denied'
  process.env.OPENYAP_MICROPHONE = 'denied'

  const platform = createPlatform()

  expect(platform.accessibility()).toBe('denied')
  expect(getMicrophone()).toBe('denied')

  process.env.OPENYAP_ACCESSIBILITY = 'granted'
  process.env.OPENYAP_MICROPHONE = 'granted'

  expect(platform.accessibility()).toBe('granted')
  expect(getMicrophone()).toBe('granted')
})
