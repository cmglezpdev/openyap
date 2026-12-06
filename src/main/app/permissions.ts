import { app, session, systemPreferences } from 'electron'
import type { BrowserWindow, Session, WebContents } from 'electron'

export function installPermissions(pill: BrowserWindow, getMain: () => BrowserWindow | null): void {
  const contents = pill.webContents
  const withoutHash = (url: string): string => url.split('#')[0] ?? ''

  const trusted = (sender: WebContents | null, url: string): boolean => {
    if (!sender || sender.isDestroyed() || !url) return false
    if (sender === contents) return url === contents.getURL()

    const main = getMain()

    return (
      main !== null &&
      !main.isDestroyed() &&
      sender === main.webContents &&
      withoutHash(url) === withoutHash(sender.getURL())
    )
  }

  // Copy buttons of the app window. It is write only: a page cannot read the clipboard.
  const copies = (sender: WebContents | null, permission: string): boolean =>
    permission === 'clipboard-sanitized-write' && sender !== contents

  const check: Parameters<Session['setPermissionCheckHandler']>[0] = (
    sender,
    permission,
    _origin,
    details,
  ) =>
    (copies(sender, permission) || (permission === 'media' && details.mediaType === 'audio')) &&
    details.isMainFrame &&
    trusted(sender, details.requestingUrl ?? '')

  const request: Parameters<Session['setPermissionRequestHandler']>[0] = (
    sender,
    permission,
    callback,
    details,
  ) => {
    if (copies(sender, permission)) {
      callback(details.isMainFrame && trusted(sender, details.requestingUrl))

      return
    }

    if (
      permission !== 'media' ||
      !details.isMainFrame ||
      !trusted(sender, details.requestingUrl) ||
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
  }

  // The pill has its own session, and the app window uses the default one.
  for (const target of [contents.session, session.defaultSession]) {
    target.setPermissionCheckHandler(check)
    target.setPermissionRequestHandler(request)
  }
}
