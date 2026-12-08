import type { Release, UpdateState } from '@shared/update'
import { errorMessage } from '@shared/lib/error-message'

export type UpdateEvent =
  | { type: 'check' }
  | { type: 'notAvailable'; checkedAt: number }
  | { type: 'available'; release: Release }
  | { type: 'install'; busy: boolean }
  | { type: 'progress'; received: number; total: number }
  | { type: 'downloaded'; busy: boolean }
  | { type: 'dictationIdle' }
  | { type: 'failed'; message: string }

export function updateTransition(state: UpdateState, event: UpdateEvent): UpdateState {
  if (state.kind === 'unsupported') return state

  switch (event.type) {
    case 'check':
      return state.kind === 'idle' || state.kind === 'available' || state.kind === 'error'
        ? { kind: 'checking' }
        : state
    case 'notAvailable':
      return state.kind === 'checking' ? { kind: 'idle', checkedAt: event.checkedAt } : state
    case 'available':
      return state.kind === 'checking' ? { kind: 'available', release: event.release } : state

    case 'install': {
      const release =
        state.kind === 'available'
          ? state.release
          : state.kind === 'error' && state.retry === 'download'
            ? state.release
            : null

      if (!release) return state

      return event.busy
        ? { kind: 'waiting', release, stage: 'download' }
        : { kind: 'downloading', release, received: 0, total: 0 }
    }

    case 'progress':
      return state.kind === 'downloading'
        ? { ...state, received: event.received, total: event.total }
        : state
    case 'downloaded':
      return state.kind === 'downloading'
        ? event.busy
          ? { kind: 'waiting', release: state.release, stage: 'install' }
          : { kind: 'installing', release: state.release }
        : state
    case 'dictationIdle':
      return state.kind === 'waiting'
        ? state.stage === 'download'
          ? { kind: 'downloading', release: state.release, received: 0, total: 0 }
          : { kind: 'installing', release: state.release }
        : state
    case 'failed':
      if (state.kind === 'checking')
        return { kind: 'error', message: event.message, retry: 'check' }
      if (state.kind === 'downloading')
        return { kind: 'error', message: event.message, retry: 'download', release: state.release }

      return state

    default: {
      const exhaustive: never = event

      return exhaustive
    }
  }
}

export function parseReleaseNotes(text: string): Release['notes'] {
  const notes: Release['notes'] = []
  let section: Release['notes'][number] | undefined

  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('### ')) {
      section = { title: line.slice(4).trim(), items: [] }
      notes.push(section)
    } else if (line.startsWith('* ') && section) section.items.push(line.slice(2).trim())
  }

  return notes
}

// electron-updater errors carry the full HTTP response, headers and cookies included.
// The popover shows one short line, and the full error goes to the log.
export function updateErrorMessage(error: unknown): string {
  const message = errorMessage(error)
  const status = /HttpError: (\d{3})/.exec(message)?.[1]

  if (/code requirement|did not pass validation/i.test(message))
    return "The update isn't signed by OpenYap."
  if (/sha512 checksum mismatch/i.test(message)) return 'The download was damaged.'
  if (/net::ERR_|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT/.test(message))
    return "Couldn't reach the update server."
  if (status) return `The update server answered ${status}.`

  const line = message.split('\n')[0]?.trim() ?? ''

  if (!line) return 'Something went wrong.'

  return line.length > 120 ? `${line.slice(0, 119)}…` : line
}

// Before the first release, the feed answers 404 for latest-mac.yml.
export function noPublishedRelease(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND'
  )
}
