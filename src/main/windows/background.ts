import { app } from 'electron'
import type { BrowserWindow } from 'electron'
import { env } from '@main/app/env'

// Test runs set OPENYAP_BACKGROUND=1 so the app never takes focus, shows no Dock icon,
// and draws nothing on the desktop of the person using this Mac.
export const background = env.OPENYAP_BACKGROUND === '1'

export function showWindow(window: BrowserWindow): void {
  if (background) {
    showOverlay(window)

    return
  }

  void app.dock?.show()
  window.show()
  window.focus()
}

export function showOverlay(window: BrowserWindow): void {
  if (background) {
    // macOS moves an off-screen window back onto a display, so the window is made invisible instead.
    window.setOpacity(0)
    window.setIgnoreMouseEvents(true)
  }

  window.showInactive()
}
