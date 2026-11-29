import type { HistoryAction } from '../shared/history'
import type { SessionId } from '../shared/session'
import type { Dictation } from './dictation/dictation'
import type { createPipeline } from './pipeline'
import type { History, HistoryRow } from './storage/history'
import type { SettingsStore } from './storage/settings'

export function historyActions(row: HistoryRow): HistoryAction[] {
  if (row.state === 'failed') return row.step === 'transcribing' ? ['retry'] : ['paste']
  if (row.state !== 'delivered' || row.cleanupError === null) return []
  return [...(row.rawText ? ['clean' as const] : []), ...(row.audioPath ? ['transcribe' as const] : [])]
}

export function createHistoryActions(deps: {
  history: History
  dictation: Dictation
  pipeline: ReturnType<typeof createPipeline>
  settings: SettingsStore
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
      if (!row || !historyActions(row).includes(action)) throw new Error('This action is not available for this dictation')
      if (busy.has(id)) throw new Error('This dictation is already being processed')
      if (row.state === 'failed') {
        const source = { id, startedAt: row.startedAt, audioPath: row.audioPath }
        const result = deps.dictation.retry(row.step === 'transcribing'
          ? { ...source, from: 'audio' }
          : { ...source, from: 'text', rawText: row.rawText, finalText: row.finalText, cleanupError: row.cleanupError })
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
        try {
          if (action === 'transcribe' && row.audioPath) {
            const transcript = await deps.pipeline.transcribe({ sessionId: id, audioPath: row.audioPath })
            if (!transcript.trim()) throw new Error('No speech detected')
            rawText = transcript
            finalText = transcript
          }
          const cleaned = await deps.pipeline.clean({ sessionId: id, rawText })
          if (!cleaned.trim()) throw new Error('Cleanup returned no text')
          finalText = cleaned
        } catch (error) { cleanupError = error instanceof Error ? error.message : String(error) }
        deps.history.saveRedo(id, { rawText, finalText, cleanupError, audioPath: cleanupError !== null ? row.audioPath : null })
        if (cleanupError === null && row.audioPath) await deps.removeAudio(row.audioPath).catch(error => { console.error('Deleting history audio failed', error) })
      } finally { busy.delete(id); changed() }
    },
  }
}
export type HistoryActions = ReturnType<typeof createHistoryActions>
