import type { Dictation } from '@main/dictation/dictation'
import type { Platform } from '@main/platform/platform'
import type { SettingsStore } from '@main/storage/settings'
import { log } from '@main/app/log'

export const resumeGraceMs = 750
export const resumeObservationMs = 163

type State =
  | { kind: 'idle' | 'untouched' }
  | { kind: 'reading'; token: symbol }
  | { kind: 'paused'; pause: Promise<boolean> }
  | { kind: 'resuming'; pause: Promise<boolean>; timer: ReturnType<typeof setTimeout> }
  | { kind: 'playing'; play: Promise<boolean> }
  | { kind: 'played'; until: number }
  | { kind: 'disposed'; done: Promise<void> }

export function createMediaControl({
  dictation,
  settings,
  platform,
}: {
  dictation: Pick<Dictation, 'getState' | 'subscribe'>
  settings: Pick<SettingsStore, 'get'>
  platform: Pick<Platform, 'mediaPlaying' | 'media'>
}) {
  let state: State = { kind: 'idle' }
  const pending = new Set<Promise<boolean>>()

  function send(action: 'pause' | 'play'): Promise<boolean> {
    const sent = platform.media(action).then(
      () => true,
      (error) => {
        log.error(`Media ${action} failed`, error)

        return false
      },
    )

    pending.add(sent)

    void sent.then(() => {
      pending.delete(sent)
    })

    return sent
  }

  function pause(): void {
    const pause = send('pause')

    state = { kind: 'paused', pause }

    void pause.then((ok) => {
      if (ok || (state.kind !== 'paused' && state.kind !== 'resuming') || state.pause !== pause)
        return
      if (state.kind === 'resuming') {
        clearTimeout(state.timer)
        state = { kind: 'idle' }
      } else state = { kind: 'untouched' }
    })
  }

  function update(): void {
    const recording = dictation.getState().sessions.some((session) => session.state === 'recording')

    switch (state.kind) {
      case 'idle':
      case 'playing':

      case 'played': {
        if (!recording) return
        if (!settings.get().pauseMedia) {
          state = { kind: 'untouched' }

          return
        }
        if (state.kind === 'playing' || (state.kind === 'played' && Date.now() < state.until)) {
          pause()

          return
        }

        const token = Symbol()

        state = { kind: 'reading', token }

        void platform
          .mediaPlaying()
          .catch(() => false)
          .then((playing) => {
            if (state.kind !== 'reading' || state.token !== token) return
            if (playing && settings.get().pauseMedia) pause()
            else state = { kind: 'untouched' }
          })

        return
      }

      case 'reading':
      case 'untouched':
        if (!recording) state = { kind: 'idle' }

        return

      case 'paused': {
        const pause = state.pause

        if (!recording)
          state = {
            kind: 'resuming',
            pause,
            timer: setTimeout(() => {
              void pause.then((ok) => {
                if (!ok || state.kind !== 'resuming' || state.pause !== pause) return

                const play = send('play')

                state = { kind: 'playing', play }

                void play.then((ok) => {
                  if (state.kind !== 'playing' || state.play !== play) return

                  state = ok
                    ? { kind: 'played', until: Date.now() + resumeObservationMs }
                    : { kind: 'idle' }
                })
              })
            }, resumeGraceMs),
          }

        return
      }

      case 'resuming':
        if (recording) {
          clearTimeout(state.timer)
          state = { kind: 'paused', pause: state.pause }
        }

        return
      case 'disposed':
        return
    }
  }

  const off = dictation.subscribe(update)

  update()

  return {
    dispose(): Promise<void> {
      if (state.kind === 'disposed') return state.done

      off()
      if (state.kind === 'resuming') clearTimeout(state.timer)

      const resume =
        state.kind === 'paused' || state.kind === 'resuming'
          ? state.pause.then((ok) => (ok ? send('play') : false))
          : Promise.resolve(false)

      const done = Promise.all([...pending, resume]).then(() => {})

      state = { kind: 'disposed', done }

      return done
    },
  }
}
