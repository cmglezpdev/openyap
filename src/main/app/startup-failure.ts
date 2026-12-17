import { app, dialog } from 'electron'
import { errorMessage } from '@shared/lib/error-message'
import { env } from './env'
import { log } from './log'

/** Tell the user why OpenYap could not start, then quit. A hidden run only prints it, so no dialog blocks the screen. */
export function failStartup(error: unknown): void {
  const reason = errorMessage(error)

  log.error('OpenYap could not start', error)

  if (env.OPENYAP_BACKGROUND !== '1') dialog.showErrorBox("OpenYap can't start", reason)

  app.exit(1)
}
