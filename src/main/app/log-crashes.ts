import { app } from 'electron'
import { log } from './log'

/** Log the failures that never reach a catch: main-process crashes, dead processes, and errors a window prints. */
export function logCrashes(): void {
  // The monitor only observes, so Electron still reports the exception as it does without it.
  process.on('uncaughtExceptionMonitor', (error, origin) => {
    log.error('Uncaught exception', error, { origin })
  })

  process.on('unhandledRejection', (reason) => {
    log.error('Unhandled rejection', reason)
  })

  app.on('render-process-gone', (_event, contents, { reason, exitCode }) => {
    log.error('A window process quit', undefined, { url: contents.getURL(), reason, exitCode })
  })

  app.on('child-process-gone', (_event, { type, reason, exitCode, name }) => {
    log.error('A child process quit', undefined, { type, name, reason, exitCode })
  })

  app.on('web-contents-created', (_event, contents) => {
    contents.on('console-message', ({ level, message, sourceId, lineNumber }) => {
      if (level === 'error')
        log.error('A window logged an error', undefined, {
          message,
          source: `${sourceId}:${lineNumber}`,
        })
    })
  })
}
