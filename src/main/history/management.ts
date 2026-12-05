import { rmSync, statSync } from 'node:fs'
import type { SessionId } from '@shared/session'
import type { HistoryActions } from './actions'
import type { History, HistoryRow } from '@main/storage/history'
import type { Usage } from '@main/storage/usage'

const schedule = (callback: () => void, delay: number): (() => void) => {
  const timer = setTimeout(callback, delay)

  return () => clearTimeout(timer)
}

function audioSize(path: string): number | null {
  try {
    const stat = statSync(path)

    return stat.isFile() ? stat.size : null
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null

    throw error
  }
}

export function createHistoryManagement(deps: {
  history: History
  usage: Pick<Usage, 'eraseText' | 'batch'>
  actions: Pick<HistoryActions, 'isBusy'>
  recordingPath(id: SessionId): string
  showItemInFolder(path: string): void
  schedule?: typeof schedule
  removeAudio?: (path: string) => void
}) {
  const pending = new Map<SessionId, () => void>()
  const removeAudio = deps.removeAudio ?? ((path: string) => rmSync(path, { force: true }))

  function removable(row: HistoryRow): boolean {
    return ['delivered', 'recovered', 'failed'].includes(row.state) && !deps.actions.isBusy(row.id)
  }

  function commit(id: SessionId): void {
    removeAudio(deps.recordingPath(id))
    deps.usage.eraseText(id)
    deps.history.delete(id)
    pending.get(id)?.()
    pending.delete(id)
  }

  function batch(work: () => void): void {
    deps.history.batch(() => deps.usage.batch(work))
  }

  function hasAudio(row: HistoryRow): boolean {
    return audioSize(deps.recordingPath(row.id)) !== null
  }

  return {
    hasAudio,
    deleteEntry(id: SessionId): void {
      if (pending.has(id)) return

      const row = deps.history.get(id)

      if (!row || !removable(row))
        throw new Error('This dictation cannot be deleted while it is being processed')

      deps.history.hide(id)

      pending.set(
        id,
        (deps.schedule ?? schedule)(() => {
          try {
            commit(id)
          } catch (error) {
            pending.delete(id)
            deps.history.restore(id)
            console.error('Deleting history failed', error)
          }
        }, 5000),
      )
    },
    undoDeleteEntry(id: SessionId): void {
      const cancel = pending.get(id)

      if (!cancel) throw new Error('This dictation is no longer waiting to be deleted')

      cancel()
      pending.delete(id)
      deps.history.restore(id)
    },
    flush(): void {
      for (const id of pending.keys()) {
        try {
          commit(id)
        } catch (error) {
          console.error('Deleting history failed', error)
        }
      }
    },
    clear(): void {
      batch(() => {
        for (const id of pending.keys()) commit(id)
        for (const row of deps.history.settled()) if (removable(row)) commit(row.id)
      })
    },
    deleteAudio(): void {
      batch(() => {
        for (const row of deps.history.settled()) {
          if (!removable(row)) continue

          removeAudio(deps.recordingPath(row.id))
          deps.history.deleteAudio(row.id)
        }
      })
    },
    revealAudio(id: SessionId): void {
      const row = deps.history.get(id)

      if (!row || !hasAudio(row)) throw new Error('The recording is missing')

      deps.showItemInFolder(deps.recordingPath(id))
    },
    storage(): { bytes: number; files: number } {
      let bytes = 0
      let files = 0

      for (const row of deps.history.settled()) {
        const size = audioSize(deps.recordingPath(row.id))

        if (size === null) continue

        bytes += size
        files++
      }

      return { bytes, files }
    },
  }
}

export type HistoryManagement = ReturnType<typeof createHistoryManagement>
