import { ipcMain } from 'electron'
import type { BrowserWindow } from 'electron'
import { channel, intents } from '@shared/ipc'
import type { Intent, Payload, PillEvents } from '@shared/ipc'

export type IntentHandlers = { [K in Intent]: (payload: Payload<K>) => void | Promise<void> }

export function sendPill<K extends keyof PillEvents>(
  pill: BrowserWindow,
  name: K,
  payload: PillEvents[K],
): void {
  if (!pill.isDestroyed()) pill.webContents.send(channel(name), payload)
}

export function registerPillIpc(pill: BrowserWindow, handlers: IntentHandlers): void {
  function register<K extends Intent>(name: K): () => void {
    const handler = (event: Electron.IpcMainEvent, payload: unknown): void => {
      if (event.sender !== pill.webContents || event.senderFrame !== pill.webContents.mainFrame)
        return

      const parsed = intents[name].safeParse(payload)

      if (!parsed.success) return

      void Promise.resolve(handlers[name](parsed.data as Payload<K>)).catch((error) => {
        console.error(`Pill intent ${name} failed`, error)
      })
    }

    ipcMain.on(channel(name), handler)

    return () => ipcMain.removeListener(channel(name), handler)
  }

  const unregister = (Object.keys(intents) as Intent[]).map(register)

  pill.once('closed', () => {
    for (const remove of unregister) remove()
  })
}
