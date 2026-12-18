import type { AppEventPayload } from '@shared/app-ipc'
import type { HotkeyAction } from '@shared/hotkeys'
import type { Platform } from '@main/platform/platform'

const pages = {
  openHistory: 'history',
  openAnalytics: 'analytics',
  openDictionary: 'dictionary',
  openSettings: 'settings',
} satisfies Record<Extract<HotkeyAction, `open${string}`>, AppEventPayload<'navigate'>>

export function isPageAction(action: HotkeyAction): action is keyof typeof pages {
  return Object.hasOwn(pages, action)
}

export function createPageHotkeys({
  platform,
  main,
}: {
  platform: Pick<Platform, 'onHotkey'>
  main: { open(page: AppEventPayload<'navigate'>): void }
}) {
  return platform.onHotkey((event) => {
    if (event.phase !== 'down' || !isPageAction(event.action)) return

    performance.mark('openyap:main-window:open')
    main.open(pages[event.action])
  })
}
