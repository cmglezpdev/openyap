import type { RecordingSound, SoundCue } from '@shared/sounds'
import feltStart from './felt-start.wav?inline'
import feltStop from './felt-stop.wav?inline'
import feltDuoStart from './felt-duo-start.wav?inline'
import feltDuoStop from './felt-duo-stop.wav?inline'
import thockStart from './thock-start.wav?inline'
import thockStop from './thock-stop.wav?inline'
import popStart from './pop-start.wav?inline'
import popStop from './pop-stop.wav?inline'
import tickStart from './tick-start.wav?inline'
import tickStop from './tick-stop.wav?inline'
import chimeStart from './chime-start.wav?inline'
import chimeStop from './chime-stop.wav?inline'

const sounds: Record<Exclude<RecordingSound, 'off'>, Record<SoundCue, string>> = {
  felt: { start: feltStart, stop: feltStop },
  'felt-duo': { start: feltDuoStart, stop: feltDuoStop },
  thock: { start: thockStart, stop: thockStop },
  pop: { start: popStart, stop: popStop },
  tick: { start: tickStart, stop: tickStop },
  chime: { start: chimeStart, stop: chimeStop },
}

export function createSoundPlayer() {
  let context: AudioContext | undefined
  const buffers = new Map<string, Promise<AudioBuffer>>()
  const sources = new Set<AudioBufferSourceNode>()
  let generation = 0

  return {
    stop(): void {
      generation++
      for (const source of sources) source.stop()
      sources.clear()
    },
    dispose(): void {
      generation++
      for (const source of sources) source.stop()
      sources.clear()
      void context?.close()
    },
    async play(sound: RecordingSound, cue: SoundCue): Promise<void> {
      if (sound === 'off') return

      const current = generation

      const audio = (context ??= new AudioContext())
      const asset = sounds[sound][cue]
      let buffer = buffers.get(asset)

      if (!buffer) {
        const bytes = Uint8Array.from(atob(asset.slice(asset.indexOf(',') + 1)), (character) =>
          character.charCodeAt(0),
        )

        buffer = audio.decodeAudioData(bytes.buffer)
        buffers.set(asset, buffer)
      }

      const [decoded] = await Promise.all([buffer, audio.resume()])

      if (current !== generation) return

      const source = audio.createBufferSource()

      source.buffer = decoded
      source.connect(audio.destination)

      const ended = new Promise<void>((resolve) => {
        source.onended = () => {
          sources.delete(source)
          source.disconnect()
          resolve()
        }
      })

      source.start()
      sources.add(source)
      performance.mark(`openyap:sound:${cue}:${sound}`)
      await ended
    },
  }
}
