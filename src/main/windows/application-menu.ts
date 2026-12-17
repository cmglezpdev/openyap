import { Menu } from 'electron'
import type { AppEventPayload } from '@shared/app-ipc'

export function createApplicationMenu(
  main: { open(page: AppEventPayload<'navigate'>): void },
  showLogs: () => void,
) {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'OpenYap',
        submenu: [
          {
            id: 'about',
            label: 'About OpenYap',
            click() {
              performance.mark('openyap:main-window:open')
              main.open('about')
            },
          },
          { type: 'separator' },
          { role: 'services' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit', label: 'Quit OpenYap' },
        ],
      },
      { role: 'fileMenu' },
      { role: 'editMenu' },
      { role: 'viewMenu' },
      { role: 'windowMenu' },
      { role: 'help', submenu: [{ label: 'Show Logs', click: showLogs }] },
    ]),
  )
}
