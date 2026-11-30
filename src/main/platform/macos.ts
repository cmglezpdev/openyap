import type { ProjectRule } from '@shared/project-rules'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { app, systemPreferences } from 'electron'
import { createHelperProcess } from './helper-process'
import { mediaPlaying } from './media-playing'
import { projectFor } from './project-rules'
import type { Platform } from './platform'

export function createMacosPlatform(getRules: () => readonly ProjectRule[] = () => []): Platform {
  const path = app.isPackaged
    ? join(process.resourcesPath, 'openyap-helper')
    : join(app.getAppPath(), 'native/macos-helper/.build/release/openyap-helper')

  const helper = createHelperProcess({ spawn: () => spawn(path, [], { stdio: 'pipe' }) })

  return {
    async paste(text) {
      const { result, read } = await helper.paste(text)

      performance.mark('openyap:paste-reply')

      return {
        read,
        target: {
          bundleId: result.bundleId,
          appName: result.appName,
          windowTitle: result.windowTitle,
          project: projectFor(result.bundleId, result, getRules()),
        },
      }
    },
    settle: helper.settle,
    mediaPlaying,
    async media(action) {
      performance.mark(`openyap:media-send:${action}`)
      await helper.media(action)
      performance.mark(`openyap:media-reply:${action}`)
    },
    setHotkeys: helper.setHotkeys,
    onHotkey: (listener) =>
      helper.onHotkey((event) => {
        // `at` is the event time on the process.hrtime clock. The mark carries it on the performance clock.
        const startTime = performance.now() - (Number(process.hrtime.bigint()) / 1e6 - event.at)

        performance.mark(`openyap:hotkey:${event.action}:${event.phase}`, {
          startTime,
          detail: { receivedAt: performance.now() },
        })

        listener(event)
      }),
    accessibility: () =>
      systemPreferences.isTrustedAccessibilityClient(false) ? 'granted' : 'denied',
    requestAccessibility() {
      systemPreferences.isTrustedAccessibilityClient(true)
    },
    dispose: helper.dispose,
  }
}
