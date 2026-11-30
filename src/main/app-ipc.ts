import { ipcMain } from 'electron'
import type { BrowserWindow } from 'electron'
import { appEvents, requestNames } from '@shared/app-ipc'
import type { AppEvent, AppEventPayload } from '@shared/app-ipc'
import { appChannel } from '@shared/app-channel'
import { handleAppRequest } from './app-handlers'
import type { AppHandlers } from './app-handlers'

export function registerAppIpc(
  currentWindow: () => BrowserWindow | null,
  handlers: AppHandlers,
): void {
  for (const name of requestNames) {
    ipcMain.handle(appChannel(name), (event, input: unknown) => {
      const window = currentWindow()

      if (
        !window ||
        window.isDestroyed() ||
        event.sender !== window.webContents ||
        event.senderFrame !== window.webContents.mainFrame
      ) {
        return { ok: false, error: 'Unauthorized request' }
      }

      return handleAppRequest(handlers, name, input)
    })
  }
}

export function sendApp<K extends AppEvent>(
  window: BrowserWindow | null,
  name: K,
  payload: AppEventPayload<K>,
): void {
  if (window && !window.isDestroyed())
    window.webContents.send(appChannel(name), appEvents[name].parse(payload))
}
