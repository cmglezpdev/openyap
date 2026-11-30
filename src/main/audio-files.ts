import { readdir, rm } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { SessionId } from '@shared/session'
import type { History } from './storage/history'

export const removeAudio = (path: string): Promise<void> => rm(path, { force: true })

export const recordingPath = (directory: string, id: SessionId): string =>
  join(directory, `${id}.webm`)

// A crash can stop OpenYap between releasing a recording in its row and deleting the file. A file with no row stays, because a damaged history file may still name it.
export async function removeReleasedAudio(
  directory: string,
  history: Pick<History, 'releasedAudio'>,
): Promise<void> {
  const names = await readdir(directory).catch((error: unknown) => {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []

    throw error
  })

  const present = new Set(names)

  for (const id of history.releasedAudio()) {
    const path = recordingPath(directory, id)

    if (present.has(basename(path))) await removeAudio(path)
  }
}
