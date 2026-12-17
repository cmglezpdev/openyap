import type { ProjectRule } from '@shared/project-rules'
import { clipboard, ClipboardItem } from 'electron'
import { env } from '@main/app/env'
import { pasteMarker } from './deliverer'
import { createMacosPlatform } from './macos'
import type { Platform } from './platform'

export function createPlatform(getRules: () => readonly ProjectRule[] = () => []): Platform {
  if (env.OPENYAP_PLATFORM === 'clipboard-only')
    return {
      async notches() {
        return []
      },
      async paste(text) {
        await clipboard.write([
          new ClipboardItem({ 'text/plain': text, [pasteMarker]: new Blob([]) }),
        ])

        return {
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
