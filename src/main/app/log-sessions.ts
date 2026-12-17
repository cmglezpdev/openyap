import type { Dictation } from '@main/dictation/dictation'
import { countWords } from '@shared/lib/words'
import { recordedSeconds } from '@shared/session'
import type { Session, SessionId } from '@shared/session'
import { log } from './log'

const ended = new Set<Session['state']>(['delivered', 'failed', 'cancelled'])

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
          cleanupError: session.cleanupError,
        })

      return
    }

    case 'failed':
      log.error('Dictation failed', session.error, {
        sessionId,
        step: session.step,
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
