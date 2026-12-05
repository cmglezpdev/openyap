import { app } from 'electron'

export type LoginItem = {
  get(): boolean
  set(openAtLogin: boolean): void
  openedAtLogin(): boolean
}

export function createLoginItem(): LoginItem {
  if (app.isPackaged) {
    return {
      get: () => app.getLoginItemSettings().openAtLogin,
      set: (openAtLogin) => app.setLoginItemSettings({ openAtLogin }),
      openedAtLogin: () => app.getLoginItemSettings().wasOpenedAtLogin,
    }
  }

  let openAtLogin = false

  return {
    get: () => openAtLogin,
    set(value) {
      openAtLogin = value
    },
    openedAtLogin: () => false,
  }
}
