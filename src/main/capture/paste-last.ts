import type { Deliverer } from '@main/dictation/dictation'
import type { History } from '@main/storage/history'
import { captureErrors } from './errors'

export async function pasteLast({
  history,
  deliver,
}: {
  history: Pick<History, 'latestText'>
  deliver: Deliverer
}): Promise<void> {
  const latest = history.latestText()

  if (!latest) throw captureErrors.nothingToPaste()

  await deliver(latest)
}
