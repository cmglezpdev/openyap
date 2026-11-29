import { rm } from 'node:fs/promises'

export const removeAudio = (path: string): Promise<void> => rm(path, { force: true })
