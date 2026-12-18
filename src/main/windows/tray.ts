import { join } from 'node:path'
import { app, Menu, nativeImage, Tray } from 'electron'
import type { Dictation } from '@main/dictation/dictation'
import type { AppEventPayload } from '@shared/app-ipc'
import type { SettingsStore } from '@main/storage/settings'
import { background } from './background'
import { trayModel } from './tray-model'

export function createTray({
  dictation,
  toggle,
  main,
  settings,
}: {
  settings: Pick<SettingsStore, 'get' | 'subscribe'>
  dictation: Dictation
  toggle(): void
  main: {
    open(page?: AppEventPayload<'navigate'>): void
  }
}) {
  const image = background
    ? nativeImage.createEmpty()
    : nativeImage.createFromPath(join(app.getAppPath(), 'resources/trayTemplate.png'))

  image.setTemplateImage(true)

  const tray = new Tray(image)

  tray.setToolTip('OpenYap')

  let previous = ''

  const rebuild = (): void => {
    const model = trayModel(dictation.getState().sessions, settings.get().hotkeys)
    const serialized = JSON.stringify(model)

    if (serialized === previous) return

    previous = serialized

    tray.setContextMenu(
      Menu.buildFromTemplate(
        model.flatMap((group, index) => [
          ...(index === 0 ? [] : [{ type: 'separator' as const }]),
          ...group.map((item) => ({
            ...item,
            registerAccelerator: false,
            click() {
              if (['about', 'settings', 'history', 'analytics', 'dictionary'].includes(item.id))
                performance.mark('openyap:main-window:open')

              switch (item.id) {
                case 'toggle':
                  toggle()
                  break
                case 'analytics':
                  main.open('analytics')
                  break
                case 'history':
                  main.open('history')
                  break
                case 'dictionary':
                  main.open('dictionary')
                  break
                case 'settings':
                  main.open('settings')
                  break
                case 'about':
                  main.open('about')
                  break
                case 'quit':
                  app.quit()
                  break
              }
            },
          })),
        ]),
      ),
    )
  }

  rebuild()

  const off = dictation.subscribe(rebuild)
  const offSettings = settings.subscribe(rebuild)

  app.once('will-quit', () => {
    off()
    offSettings()
    tray.destroy()
  })

  return tray
}
