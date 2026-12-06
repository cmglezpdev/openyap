import type { ProjectRule } from '@shared/project-rules'
import { clipboard } from 'electron'
import { env } from '@main/app/env'
import { createMacosPlatform } from './macos'
import type { Platform } from './platform'

export function createPlatform(getRules: () => readonly ProjectRule[] = () => []): Platform {
  if (env.OPENYAP_PLATFORM === 'clipboard-only' || process.platform !== 'darwin')
    return {
      async notches() {
        return []
      },
      async paste(text) {
        await clipboard.writeText(text)

        return {
          async notches() {
            return []
          },
          read: true,
          target: {
            bundleId: 'test.clipboard',
            appName: 'Clipboard test',
            windowTitle: null,
            project: null,
          },
        }
      },
      async settle() {},
      async mediaPlaying() {
        return false
      },
      async media() {},
      setHotkeys() {},
      onHotkey: () => () => {},
      accessibility: () => env.OPENYAP_ACCESSIBILITY ?? 'granted',
      requestAccessibility() {},
      dispose() {},
    }

  return createMacosPlatform(getRules)
}
