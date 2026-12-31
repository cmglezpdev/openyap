import type { HistoryManagement } from './management'
import type { SettingsStore } from '@main/storage/settings'
import { log } from '@main/app/log'

const hour = 60 * 60 * 1000
const day = 24 * hour

export function startAudioRetention(
  settings: Pick<SettingsStore, 'get' | 'subscribe'>,
  management: Pick<HistoryManagement, 'deleteAudioBefore'>,
): () => void {
  const sweep = (): void => {
    const { audioRetentionDays } = settings.get()

    if (audioRetentionDays === null) return

    try {
      management.deleteAudioBefore(Date.now() - audioRetentionDays * day)
    } catch (error) {
      log.error('Deleting expired audio failed', error)
    }
  }

  sweep()

  const unsubscribe = settings.subscribe(sweep)
  const timer = setInterval(sweep, hour)

  return () => {
    clearInterval(timer)
    unsubscribe()
  }
}
