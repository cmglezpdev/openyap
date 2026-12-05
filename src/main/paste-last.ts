import type { Deliverer } from './dictation/dictation'
import type { History } from './storage/history'

export async function pasteLast({
  history,
  deliver,
}: {
  history: Pick<History, 'latestText'>
  deliver: Deliverer
}): Promise<void> {
  const text = history.latestText()

  if (!text) throw new Error('No dictation to paste yet.')

  await deliver(text)
}
