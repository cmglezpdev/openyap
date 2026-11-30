import { app, systemPreferences } from 'electron'
import type { BrowserWindow } from 'electron'

export function installPermissions(pill: BrowserWindow): void {
  const contents = pill.webContents
  const trusted = (url: string): boolean => url === contents.getURL()

  contents.session.setPermissionCheckHandler(
    (sender, permission, _origin, details) =>
      sender === contents &&
      permission === 'media' &&
      details.isMainFrame &&
      details.mediaType === 'audio' &&
      trusted(details.requestingUrl ?? ''),
  )

  contents.session.setPermissionRequestHandler((sender, permission, callback, details) => {
    if (
      sender !== contents ||
      permission !== 'media' ||
      !details.isMainFrame ||
      !trusted(details.requestingUrl) ||
      !('mediaTypes' in details) ||
      details.mediaTypes?.length !== 1 ||
      details.mediaTypes[0] !== 'audio'
    ) {
      callback(false)

      return
    }
    if (
      process.platform === 'darwin' &&
      !app.commandLine.hasSwitch('use-fake-device-for-media-stream')
    ) {
      void systemPreferences.askForMediaAccess('microphone').then(callback, () => callback(false))
    } else {
      callback(true)
    }
  })
}
