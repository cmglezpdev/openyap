import type { AppEvent, Request } from './app-ipc'

export const appChannel = (name: Request | AppEvent): string => `openyap:app:${name}`
