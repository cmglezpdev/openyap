import type { Dictation } from '@main/dictation/dictation'
import { dictationErrors } from '@main/dictation/errors'
import { countWords } from '@shared/lib/words'
import { keyRefusedMessage } from '@shared/providers'
import { recordedSeconds } from '@shared/session'
import type { Session, SessionId } from '@shared/session'
import { log } from './log'

const ended = new Set<Session['state']>(['delivered', 'failed', 'cancelled'])

const fixedReasons = new Map([
  [dictationErrors.noSpeech().message, 'no speech'],
  [dictationErrors.emptyCleanup().message, 'empty cleanup'],
])

// A provider's error can quote what it was sent, so a line keeps a category and never the message.
export function failureOf(message: string): { reason: string; status: number | null } {
  const code = /\bHTTP (\d{3})\b/.exec(message)?.[1]
  const status = code === undefined ? null : Number(code)
  const fixed = fixedReasons.get(message)

  if (fixed) return { reason: fixed, status }
  if (message.startsWith(keyRefusedMessage)) return { reason: 'key refused', status }
  if (status !== null) return { reason: 'http', status }
  if (/timed out|timeout/i.test(message)) return { reason: 'timeout', status }

  return { reason: 'other', status }
}

function logEnd(session: Session): void {
  const sessionId = session.id

  switch (session.state) {
    case 'delivered': {
      const fields = {
        sessionId,
        recordedSeconds: recordedSeconds(session),
        processingMs: Date.now() - session.stoppedAt,
        target: { bundleId: session.target.bundleId, appName: session.target.appName },
        words: countWords(session.finalText),
      }

      if (session.cleanupError === null) log.info('Dictation delivered', fields)
      else
        log.warn('Dictation delivered without cleanup', {
          ...fields,
          failure: failureOf(session.cleanupError),
        })

      return
    }

    case 'failed':
      log.error('Dictation failed', undefined, {
        sessionId,
        step: session.step,
        failure: failureOf(session.error),
        recordedSeconds: recordedSeconds(session),
      })

      return
    case 'cancelled':
      log.info('Dictation cancelled', { sessionId })
  }
}

/** One line for each dictation that ends, with counts and durations but never its text or window title. */
export function logSessions(dictation: Pick<Dictation, 'subscribe'>): () => void {
  const logged = new Set<SessionId>()

  return dictation.subscribe(({ sessions }) => {
    for (const session of sessions) {
      if (logged.has(session.id) || !ended.has(session.state)) continue

      logged.add(session.id)
      logEnd(session)
    }
  })
}
