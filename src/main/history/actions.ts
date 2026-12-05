import type { HistoryAction } from '@shared/history'
import type { SessionId } from '@shared/session'
import type { createPipeline } from '@main/models/pipeline'
import type { History, HistoryRow } from '@main/storage/history'
import type { SettingsStore } from '@main/storage/settings'

export function availableActions(row: HistoryRow): HistoryAction[] {
  if (row.state === 'failed' && row.step === 'transcribing')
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
  pipeline: ReturnType<typeof createPipeline>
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
        console.error('History action subscriber failed', error)
      }
    }
  }

  async function transcribe(id: SessionId): Promise<string> {
    const rawText = await deps.pipeline.transcribe({
      sessionId: id,
      audioPath: deps.recordingPath(id),
    })

    if (!rawText.trim()) throw new Error('No speech detected')

    return rawText
  }

  // A retry keeps the transcript it already paid for, so a failure or a quit during cleanup does not buy it twice.
  async function retryTranscript(row: HistoryRow): Promise<string> {
    if (row.rawText !== null) return row.rawText

    try {
      const rawText = await transcribe(row.id)

      deps.history.saveTranscript(row.id, rawText)

      return rawText
    } catch (error) {
      deps.history.saveFailure(row.id, error instanceof Error ? error.message : String(error))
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

      if (!row || !availableActions(row).includes(action))
        throw new Error('This action is not available for this dictation')
      if (busy.has(id)) throw new Error('This dictation is already being processed')
      if (action === 'clean' && !deps.settings.get().models.cleanup)
        throw new Error('Cleanup model is not configured')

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
          const cleaned = deps.settings.get().models.cleanup
            ? await deps.pipeline.clean({ sessionId: id, rawText })
            : rawText

          if (!cleaned.trim()) throw new Error('Cleanup returned no text')

          finalText = cleaned
        } catch (error) {
          if (action === 'transcribe') throw error

          cleanupError = error instanceof Error ? error.message : String(error)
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
