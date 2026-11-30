import { join } from 'node:path'
import { app, Menu, nativeImage, Tray } from 'electron'
import type { Dictation } from '@main/dictation/dictation'
import type { AppEventPayload } from '@shared/app-ipc'
import { background } from './background'
import { trayModel } from './tray-model'

export function createTray({
  dictation,
  toggle,
  open,
}: {
  dictation: Dictation
  toggle(): void
  open(page?: AppEventPayload<'navigate'>): void
}) {
  const image = background
    ? nativeImage.createEmpty()
    : nativeImage.createFromPath(join(app.getAppPath(), 'resources/trayTemplate.png'))

  image.setTemplateImage(true)

  const tray = new Tray(image)

  tray.setToolTip('OpenYap')

  let previous = ''

  const rebuild = (): void => {
    const model = trayModel(dictation.getState().sessions)
    const serialized = JSON.stringify(model)

    if (serialized === previous) return

    previous = serialized

    tray.setContextMenu(
      Menu.buildFromTemplate(
        model.map((item) => ({
          ...item,
          click() {
            if (['open', 'settings', 'history', 'analytics'].includes(item.id))
              performance.mark('openyap:main-window:open')

            switch (item.id) {
              case 'toggle':
                toggle()
                break
              case 'analytics':
                open('analytics')
                break
              case 'history':
                open('history')
                break
              case 'settings':
                open('settings')
                break
              case 'open':
                open()
                break
              case 'quit':
                app.quit()
                break
            }
          },
        })),
      ),
    )
  }

  rebuild()

  const off = dictation.subscribe(rebuild)

  app.once('will-quit', () => {
    off()
    tray.destroy()
  })

  return tray
}
