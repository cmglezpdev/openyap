import type { HistoryAction } from '../shared/history'
import type { RetrySource, SessionId } from '../shared/session'
import type { Dictation } from './dictation/dictation'
import type { createPipeline } from './pipeline'
import type { History, HistoryRow } from './storage/history'
import type { SettingsStore } from './storage/settings'

export function availableActions(row: HistoryRow): HistoryAction[] {
  if (row.state === 'failed') return row.step === 'transcribing' ? ['retry'] : ['paste']
  if (row.state !== 'delivered' || row.cleanupError === null) return []
  return [...(row.rawText ? ['clean' as const] : []), ...(row.audioPath ? ['transcribe' as const] : [])]
}

function retrySource(row: Extract<HistoryRow, { state: 'failed' }>, audioPath: string): RetrySource {
  const source = { id: row.id, startedAt: row.startedAt, audioPath }
  if (row.step === 'delivering') return { ...source, from: 'text', rawText: row.rawText, finalText: row.finalText, cleanupError: row.cleanupError }
  return row.rawText === null ? { ...source, from: 'audio' } : { ...source, from: 'transcript', rawText: row.rawText }
}

export function createHistoryActions(deps: {
  history: History
  dictation: Dictation
  pipeline: ReturnType<typeof createPipeline>
  settings: SettingsStore
  recordingPath(id: SessionId): string
  removeAudio(path: string): Promise<void>
}) {
  const busy = new Set<SessionId>()
  const listeners = new Set<() => void>()
  function changed(): void {
    for (const listener of [...listeners]) { try { listener() } catch (error) { console.error('History action subscriber failed', error) } }
  }
  return {
    isBusy: (id: SessionId): boolean => busy.has(id),
    subscribe(listener: () => void): () => void { listeners.add(listener); return () => { listeners.delete(listener) } },
    async run(id: SessionId, action: HistoryAction): Promise<void> {
      const row = deps.history.get(id)
      if (!row || !availableActions(row).includes(action)) throw new Error('This action is not available for this dictation')
      if (busy.has(id)) throw new Error('This dictation is already being processed')
      if (row.state === 'failed') {
        const result = deps.dictation.retry(retrySource(row, deps.recordingPath(id)))
        if (!result.ok) throw new Error('This dictation cannot be retried now')
        return
      }
      if (row.state !== 'delivered') throw new Error('This action is not available for this dictation')
      if (!deps.settings.get().models.cleanup) throw new Error('Cleanup model is not configured')
      busy.add(id)
      changed()
      try {
        let rawText = row.rawText
        let finalText = row.finalText
        let cleanupError: string | null = null
        if (action === 'transcribe') {
          rawText = await deps.pipeline.transcribe({ sessionId: id, audioPath: deps.recordingPath(id) })
          if (!rawText.trim()) throw new Error('No speech detected')
          finalText = rawText
        }
        try {
          const cleaned = await deps.pipeline.clean({ sessionId: id, rawText })
          if (!cleaned.trim()) throw new Error('Cleanup returned no text')
          finalText = cleaned
        } catch (error) { cleanupError = error instanceof Error ? error.message : String(error) }
        deps.history.saveRedo(id, { rawText, finalText, cleanupError, audioPath: cleanupError !== null ? row.audioPath : null })
        if (cleanupError === null && row.audioPath !== null) await deps.removeAudio(deps.recordingPath(id)).catch(error => { console.error('Deleting history audio failed', error) })
      } finally { busy.delete(id); changed() }
    },
  }
}
export type HistoryActions = ReturnType<typeof createHistoryActions>
