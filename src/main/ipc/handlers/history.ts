import { countWords } from '@shared/lib/words'
import type { HistoryManagement } from '@main/history/management'
import type { Usage } from '@main/storage/usage'
import { availableActions } from '@main/history/actions'
import type { HistoryActions } from '@main/history/actions'
import { historyErrors } from '@main/history/errors'
import type { History } from '@main/storage/history'
import type { AppHandlers } from '@main/ipc/app-handlers'

export function createHistoryHandlers({
  history,
  historyWarning,
  usage,
  actions,
  copyText,
  historyManagement,
}: {
  history: History
  historyWarning: string | null
  usage: Usage
  actions: HistoryActions
  copyText(text: string): Promise<void>
  historyManagement: HistoryManagement
}): Pick<
  AppHandlers,
  | 'listUsage'
  | 'listHistory'
  | 'listHistoryFilters'
  | 'historyStorage'
  | 'deleteHistoryEntry'
  | 'undoDeleteHistoryEntry'
  | 'clearHistory'
  | 'deleteHistoryAudio'
  | 'revealHistoryAudio'
  | 'listDictatedApps'
  | 'runHistoryAction'
  | 'copyHistoryText'
> {
  return {
    async listUsage() {
      return usage.list()
    },
    async listHistory({ limit, ...query }) {
      const { rows, more, total } = history.list(limit, query)

      return {
        more,
        total,
        warning: historyWarning,
        entries: rows.map((row) => {
          const hasAudio = historyManagement.hasAudio(row)
          const untranscribed = row.state === 'cancelled' && row.rawText === null

          return {
            id: row.id,
            startedAt: row.startedAt,
            state: row.state,
            text: row.finalText ?? row.rawText,
            rawText: row.finalText !== null && row.rawText !== row.finalText ? row.rawText : null,
            words:
              (row.finalText ?? row.rawText) === null
                ? null
                : countWords(row.finalText ?? row.rawText ?? ''),
            costUsd: row.costUsd,
            audioSeconds: row.audioSeconds,
            hasAudio,
            error: row.error,
            cleanupError: row.cleanupError,
            target: row.target,
            actions: availableActions(row).filter(
              (action) => hasAudio || (action !== 'transcribe' && !untranscribed),
            ),
            busy: actions.isBusy(row.id),
          }
        }),
      }
    },
    async listHistoryFilters() {
      return history.filters()
    },
    async historyStorage() {
      return historyManagement.storage()
    },
    async deleteHistoryEntry({ id }) {
      historyManagement.deleteEntry(id)
    },
    async undoDeleteHistoryEntry({ id }) {
      historyManagement.undoDeleteEntry(id)
    },
    async clearHistory() {
      historyManagement.clear()
    },
    async deleteHistoryAudio() {
      historyManagement.deleteAudio()
    },
    async revealHistoryAudio({ id }) {
      historyManagement.revealAudio(id)
    },
    async listDictatedApps() {
      return history.apps()
    },
    async runHistoryAction({ id, action }) {
      await actions.run(id, action)
    },
    async copyHistoryText({ id }) {
      const row = history.get(id)
      const text = row?.finalText ?? row?.rawText

      if (!text) throw historyErrors.noText()

      await copyText(text)
    },
  }
}
