import type { Release, UpdateState } from '@shared/update'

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
