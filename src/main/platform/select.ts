import type { ProjectRule } from '@shared/project-rules'
import { app, clipboard } from 'electron'
import { z } from 'zod'
import { createMacosPlatform } from './macos'
import type { Platform } from './platform'

export function createPlatform(getRules: () => readonly ProjectRule[] = () => []): Platform {
  if (!app.isPackaged) {
    const mode = z.enum(['clipboard-only']).optional().parse(process.env.OPENYAP_PLATFORM)
    const forced = z.enum(['granted', 'denied']).optional().parse(process.env.OPENYAP_ACCESSIBILITY)

    if (mode)
      return {
        async paste(text) {
          await clipboard.writeText(text)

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
        accessibility: () =>
          z
            .enum(['granted', 'denied'])
            .parse(process.env.OPENYAP_ACCESSIBILITY ?? forced ?? 'granted'),
        requestAccessibility() {},
        dispose() {},
      }

    const platform = createMacosPlatform(getRules)

    return forced
      ? {
          ...platform,
          accessibility: () =>
            z.enum(['granted', 'denied']).parse(process.env.OPENYAP_ACCESSIBILITY),
        }
      : platform
  }

  return createMacosPlatform(getRules)
}
