import type { Request } from './app-ipc'

export const appChannel = (name: Request): string => `openyap:app:${name}`
