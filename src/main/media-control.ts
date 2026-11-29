import type { Dictation } from './dictation/dictation'
import type { Platform } from './platform/platform'
import type { SettingsStore } from './storage/settings'

export const resumeGraceMs = 750
type State =
  | { kind: 'idle' | 'untouched' | 'paused' }
  | { kind: 'reading'; token: symbol }
  | { kind: 'resuming'; timer: ReturnType<typeof setTimeout> }
  | { kind: 'disposed'; done: Promise<void> }

export function createMediaControl({ dictation, settings, platform }: {
  dictation: Pick<Dictation, 'getState' | 'subscribe'>
  settings: Pick<SettingsStore, 'get'>
  platform: Pick<Platform, 'mediaPlaying' | 'media'>
}) {
  let state: State = { kind: 'idle' }
  const pending = new Set<Promise<void>>()
  function send(action: 'pause' | 'play'): void {
    const sent = platform.media(action).catch(error => { console.error(`Media ${action} failed`, error) })
    pending.add(sent)
    void sent.finally(() => { pending.delete(sent) })
  }
  function update(): void {
    const recording = dictation.getState().sessions.some(session => session.state === 'recording')
    switch (state.kind) {
      case 'idle': {
        if (!recording) return
        if (!settings.get().pauseMedia) { state = { kind: 'untouched' }; return }
        const token = Symbol()
        state = { kind: 'reading', token }
        void platform.mediaPlaying().catch(() => false).then(playing => {
          if (state.kind !== 'reading' || state.token !== token) return
          if (playing && settings.get().pauseMedia) {
            state = { kind: 'paused' }
            send('pause')
          } else state = { kind: 'untouched' }
        })
        return
      }
      case 'reading':
      case 'untouched':
        if (!recording) state = { kind: 'idle' }
        return
      case 'paused':
        if (!recording) state = { kind: 'resuming', timer: setTimeout(() => {
          state = { kind: 'idle' }
          send('play')
        }, resumeGraceMs) }
        return
      case 'resuming':
        if (recording) {
          clearTimeout(state.timer)
          state = { kind: 'paused' }
        }
        return
      case 'disposed': return
    }
  }
  const off = dictation.subscribe(update)
  update()
  return {
    dispose(): Promise<void> {
      if (state.kind === 'disposed') return state.done
      off()
      if (state.kind === 'resuming') clearTimeout(state.timer)
      if (state.kind === 'paused' || state.kind === 'resuming') send('play')
      const done = Promise.all([...pending]).then(() => {})
      state = { kind: 'disposed', done }
      return done
    },
  }
}
