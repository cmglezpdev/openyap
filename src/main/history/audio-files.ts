import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { SessionId } from '@shared/session'
import type { History } from '@main/storage/history'

export const removeAudio = (path: string): Promise<void> => rm(path, { force: true })

export const recordingPath = (directory: string, id: SessionId): string =>
  join(directory, `${id}.webm`)

// A write that fails leaves no file, so a row without a recording never has one on disk.
export async function saveRecording(
  directory: string,
  id: SessionId,
  audio: Uint8Array,
  write: typeof writeFile = writeFile,
): Promise<string> {
  await mkdir(directory, { recursive: true })

  const path = recordingPath(directory, id)

  try {
    await write(path, audio, { mode: 0o600 })
  } catch (error) {
    await removeAudio(path).catch(() => {})
    throw error
  }

  return path
}

// Older versions released recordings in the row before removing the file. A file with no row stays, because a damaged history file may still name it.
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
