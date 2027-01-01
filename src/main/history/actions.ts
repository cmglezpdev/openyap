import type { HistoryAction } from '@shared/history'
import type { SessionId } from '@shared/session'
import { cleaned, transcript } from '@main/dictation/dictation'
import type { Cleaner } from '@main/dictation/dictation'
import type { Pipeline } from '@main/models/pipeline'
import { modelErrors } from '@main/models/errors'
import { historyErrors } from './errors'
import type { History, HistoryRow } from '@main/storage/history'
import type { SettingsStore } from '@main/storage/settings'
import { errorMessage } from '@shared/lib/error-message'
import { log } from '@main/app/log'

export function availableActions(row: HistoryRow): HistoryAction[] {
  if (row.state === 'cancelled' || (row.state === 'failed' && row.step === 'transcribing'))
    return row.audioPath || row.rawText !== null ? ['retry'] : []

  const settled =
    row.state === 'delivered' ||
    row.state === 'recovered' ||
    (row.state === 'failed' && row.cleanupError !== null)

  if (!settled) return []

  return [
    ...(row.cleanupError !== null && row.rawText ? ['clean' as const] : []),
    ...(row.audioPath ? ['transcribe' as const] : []),
  ]
}

// Every action makes text for its history row. None of them pastes.
export function createHistoryActions(deps: {
  history: History
  pipeline: Pick<Pipeline, 'transcribe' | 'clean'>
  settings: SettingsStore
  recordingPath(id: SessionId): string
}) {
  const busy = new Set<SessionId>()
  const listeners = new Set<() => void>()

  function changed(): void {
    for (const listener of [...listeners]) {
      try {
        listener()
      } catch (error) {
        log.error('History action subscriber failed', error)
      }
    }
  }

  const transcribe = (id: SessionId): Promise<string> =>
    transcript(deps.pipeline.transcribe, { sessionId: id, audioPath: deps.recordingPath(id) })

  const clean: Cleaner = async (input) =>
    deps.settings.get().models.cleanup ? deps.pipeline.clean(input) : input.rawText

  // A retry keeps the transcript it already paid for, so a failure or a quit during cleanup does not buy it twice.
  async function retryTranscript(row: HistoryRow): Promise<string> {
    if (row.rawText !== null) return row.rawText

    try {
      const rawText = await transcribe(row.id)

      deps.history.saveTranscript(row.id, rawText)

      return rawText
    } catch (error) {
      deps.history.saveFailure(row.id, errorMessage(error))
      throw error
    }
  }

  return {
    isBusy: (id: SessionId): boolean => busy.has(id),
    subscribe(listener: () => void): () => void {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },
    async run(id: SessionId, action: HistoryAction): Promise<void> {
      const row = deps.history.get(id)

      if (!row || !availableActions(row).includes(action)) throw historyErrors.actionUnavailable()
      if (busy.has(id)) throw historyErrors.busy()
      if (action === 'clean' && !deps.settings.get().models.cleanup)
        throw modelErrors.notConfigured('cleanup')

      busy.add(id)
      changed()

      try {
        let rawText: string

        if (action === 'retry') rawText = await retryTranscript(row)
        else if (action === 'transcribe' || row.rawText === null) rawText = await transcribe(id)
        else rawText = row.rawText

        let finalText = rawText
        let cleanupError: string | null = null

        try {
          finalText = await cleaned(clean, { sessionId: id, rawText })
        } catch (error) {
          if (action === 'transcribe') throw error

          cleanupError = errorMessage(error)
        }

        deps.history.saveText(id, {
          rawText,
          finalText,
          cleanupError,
        })
      } finally {
        busy.delete(id)
        changed()
      }
    },
  }
}

export type HistoryActions = ReturnType<typeof createHistoryActions>
