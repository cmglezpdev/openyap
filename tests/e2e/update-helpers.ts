import type { ElectronApplication } from '@playwright/test'
import type { UpdateState } from '@shared/update'

export const release = {
  version: '0.1.1',
  notes: [
    {
      title: 'Features',
      items: ['Check for updates from the sidebar', 'Show the app version in Settings'],
    },
    {
      title: 'Bug fixes',
      items: ['Keep the pill above full-screen apps', 'Paste long dictations in one piece'],
    },
  ],
}

export async function publishUpdate(app: ElectronApplication, state: UpdateState) {
  await app.evaluate(({ BrowserWindow }, state) => {
    Reflect.set(globalThis, 'updateFixtureState', state)

    BrowserWindow.getAllWindows()
      .find((window) => window.getTitle() === 'OpenYap')
      ?.webContents.send('openyap:app:update', state)
  }, state)
}

export async function fakeUpdater(app: ElectronApplication, initial: UpdateState) {
  await app.evaluate(({ BrowserWindow, ipcMain }, initial) => {
    Reflect.set(globalThis, 'updateFixtureState', initial)
    Reflect.set(globalThis, 'updateFixtureCalls', [])

    const send = (state: UpdateState) => {
      Reflect.set(globalThis, 'updateFixtureState', state)

      BrowserWindow.getAllWindows()
        .find((window) => window.getTitle() === 'OpenYap')
        ?.webContents.send('openyap:app:update', state)
    }

    for (const name of ['getUpdate', 'checkForUpdate', 'installUpdate'])
      ipcMain.removeHandler(`openyap:app:${name}`)

    ipcMain.handle('openyap:app:getUpdate', () => {
      Reflect.get(globalThis, 'updateFixtureCalls').push('getUpdate')

      return {
        ok: true,
        value: { state: Reflect.get(globalThis, 'updateFixtureState'), version: '0.1.0' },
      }
    })

    ipcMain.handle('openyap:app:checkForUpdate', () => {
      Reflect.get(globalThis, 'updateFixtureCalls').push('checkForUpdate')
      send({ kind: 'checking' })

      return { ok: true, value: undefined }
    })

    ipcMain.handle('openyap:app:installUpdate', () => {
      Reflect.get(globalThis, 'updateFixtureCalls').push('installUpdate')

      const state: UpdateState = Reflect.get(globalThis, 'updateFixtureState')

      if ('release' in state)
        send({ kind: 'downloading', release: state.release, received: 0, total: 0 })

      return { ok: true, value: undefined }
    })
  }, initial)
}

export async function updateCalls(app: ElectronApplication): Promise<string[]> {
  return app.evaluate(() => Reflect.get(globalThis, 'updateFixtureCalls'))
}
