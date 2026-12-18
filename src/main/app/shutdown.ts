import { log } from './log'

export const shutdownTimeouts = {
  /** How long quitting waits for recordings and requests in flight. */
  drainMs: 3_000,
} as const

// Each step runs even when an earlier one fails, so a broken database never costs the user their settings.
export async function shutDown({
  drain,
  steps,
  timeout,
}: {
  drain: (() => Promise<unknown>)[]
  steps: (() => unknown)[]
  timeout: number
}): Promise<void> {
  const attempt = async (run: () => unknown): Promise<void> => {
    try {
      await run()
    } catch (error) {
      log.error('Quitting step failed', error)
    }
  }

  const expired = Promise.withResolvers<void>()
  const timer = setTimeout(expired.resolve, timeout)

  await Promise.race([Promise.all(drain.map(attempt)), expired.promise])
  clearTimeout(timer)
  for (const step of steps) await attempt(step)
}
