import type { MicrophoneAccess } from '@shared/app-ipc'
import type { ProjectRule } from '@shared/project-rules'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { app, shell, systemPreferences } from 'electron'
import { env } from '@main/app/env'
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
    notches: helper.notches,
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
      env.OPENYAP_ACCESSIBILITY ??
      (systemPreferences.isTrustedAccessibilityClient(false) ? 'granted' : 'denied'),
    requestAccessibility() {
      systemPreferences.isTrustedAccessibilityClient(true)
    },
    dispose: helper.dispose,
  }
}

export function getMicrophone(): MicrophoneAccess {
  if (env.OPENYAP_MICROPHONE) return env.OPENYAP_MICROPHONE

  if (process.platform !== 'darwin') return 'granted'

  const status = systemPreferences.getMediaAccessStatus('microphone')

  // An unknown status counts as not asked, so setup offers the system prompt.
  return status === 'unknown' ? 'not-determined' : status
}

export async function requestMicrophone(): Promise<boolean> {
  if (env.OPENYAP_MICROPHONE) return env.OPENYAP_MICROPHONE === 'granted'

  if (process.platform !== 'darwin') return true
  if (getMicrophone() === 'not-determined') return systemPreferences.askForMediaAccess('microphone')
  if (getMicrophone() === 'granted') return true
  // An administrator sets a restricted status, and System Settings cannot change it.
  if (getMicrophone() === 'restricted') return false

  await shell.openExternal(
    'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone',
  )

  return false
}
