import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { app, systemPreferences } from 'electron'
import { createHelperProcess } from './helper-process'
import { projectFor } from './project-rules'
import type { Platform } from './platform'

export function createMacosPlatform(): Platform {
  const path = app.isPackaged
    ? join(process.resourcesPath, 'openyap-helper')
    : join(app.getAppPath(), 'native/macos-helper/.build/release/openyap-helper')
  const helper = createHelperProcess({ spawn: () => spawn(path, [], { stdio: 'pipe' }) })
  return {
    async paste(text) {
      const { result, read } = await helper.paste(text)
      performance.mark('openyap:paste-reply')
      return { read, target: { bundleId: result.bundleId, appName: result.appName, windowTitle: result.windowTitle, project: projectFor(result.bundleId, result) } }
    },
    settle: helper.settle,
    accessibility: () => systemPreferences.isTrustedAccessibilityClient(false) ? 'granted' : 'denied',
    requestAccessibility() { systemPreferences.isTrustedAccessibilityClient(true) },
    dispose: helper.dispose,
  }
}
