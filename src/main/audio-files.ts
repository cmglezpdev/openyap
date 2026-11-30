import { readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { sessionId } from '../shared/session'
import type { SessionId } from '../shared/session'

export const removeAudio = (path: string): Promise<void> => rm(path, { force: true })
export const recordingPath = (directory: string, id: SessionId): string => join(directory, `${id}.webm`)

// A recording can lose its row to a crash or a replaced history file, so it stays a week for recovery by hand.
const orphanAge = 7 * 24 * 60 * 60 * 1000

export async function removeOrphanAudio(directory: string, owned: ReadonlySet<string>, now = Date.now()): Promise<void> {
  const names = await readdir(directory).catch((error: unknown) => {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw error
  })
  for (const name of names) {
    const id = sessionId.safeParse(name.replace(/\.webm$/, ''))
    if (!id.success || owned.has(id.data)) continue
    const path = recordingPath(directory, id.data)
    if (path !== join(directory, name)) continue
    if (now - (await stat(path)).mtimeMs > orphanAge) await removeAudio(path)
  }
}
