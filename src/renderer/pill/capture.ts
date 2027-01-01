import { maxAudioBytes } from '@shared/ipc'
import type { CaptureCommand, OpenYap } from '@shared/ipc'
import type { Microphone } from '@shared/microphone'
import type { SessionId } from '@shared/session'
import { openMicrophone } from '@renderer/microphone/microphone'
import { hasAudibleSignal } from './audio-level'
import peakMeterUrl from './peak-meter.ts?worker&url'
import type { RecordingSound, SoundCue } from '@shared/sounds'
import { barCount } from '@shared/pill'
import { holdCancelMs } from '@shared/hotkeys'

type Recording = {
  type: 'recording'
  id: SessionId
  recorder: MediaRecorder
  stream: MediaStream
  context: AudioContext
  frame: number
  startedAt: number | null
  cancelled: boolean
  peak: number | null
}

/** A cancelled recording shorter than this was started by accident, so it is not kept. */
const minKeptMs = 1000

type Phase =
  { type: 'idle' } | { type: 'acquiring'; id: SessionId; command: 'start' | 'stop' } | Recording

export function createCapture(
  api: Pick<OpenYap, 'captureFinished' | 'captureDiscarded' | 'captureFailed'>,
  onLevels: (levels: readonly number[]) => void,
  sounds: { selected(): RecordingSound; play(sound: RecordingSound, cue: SoundCue): Promise<void> },
  microphone: () => Microphone,
) {
  let phase: Phase = { type: 'idle' }
  let heldCue: ReturnType<typeof setTimeout> | undefined

  function play(cue: SoundCue): void {
    const sound = sounds.selected()

    if (sound !== 'off')
      void sounds.play(sound, cue).catch((error) => {
        console.error('Recording sound failed', error)
      })
  }

  function release(recording: Recording): void {
    cancelAnimationFrame(recording.frame)

    recording.stream.getTracks().forEach((track) => {
      track.stop()
    })

    void recording.context.close()
    onLevels(Array.from({ length: barCount }, () => 0))
  }

  function stop(discard: boolean): void {
    if (phase.type === 'acquiring') {
      if (discard) phase = { type: 'idle' }
      else phase.command = 'stop'

      return
    }
    if (phase.type !== 'recording') return

    const recording = phase

    phase = { type: 'idle' }
    if (discard) recording.recorder.onstop = null
    if (recording.recorder.state !== 'inactive') recording.recorder.stop()

    release(recording)
  }

  async function start(id: SessionId): Promise<void> {
    stop(true)

    const acquiring: Phase = { type: 'acquiring', id, command: 'start' }

    phase = acquiring

    let stream: MediaStream | undefined
    let context: AudioContext | undefined

    try {
      stream = await openMicrophone(microphone())

      if (phase !== acquiring) {
        stream.getTracks().forEach((track) => {
          track.stop()
        })

        return
      }

      const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' })

      context = new AudioContext()
      await context.audioWorklet.addModule(peakMeterUrl)

      if (phase !== acquiring) {
        stream.getTracks().forEach((track) => {
          track.stop()
        })

        void context.close()

        return
      }

      const peakMeter = new AudioWorkletNode(context, 'openyap-peak')
      const analyser = context.createAnalyser()

      analyser.fftSize = 1024
      analyser.smoothingTimeConstant = 0.4

      const source = context.createMediaStreamSource(stream)

      source.connect(analyser)
      source.connect(peakMeter).connect(context.destination)

      const samples = new Uint8Array(analyser.frequencyBinCount)
      const levels = Array.from({ length: barCount }, () => 0)

      const recording: Recording = {
        type: 'recording',
        id,
        recorder,
        stream,
        context,
        frame: 0,
        startedAt: null,
        cancelled: false,
        peak: null,
      }

      peakMeter.port.onmessage = (event: MessageEvent<unknown>) => {
        if (typeof event.data !== 'number' || !Number.isFinite(event.data)) return
        if (!hasAudibleSignal(recording.peak ?? 0) && hasAudibleSignal(event.data))
          performance.mark(`openyap:audio-signal:${id}`)

        recording.peak = Math.max(recording.peak ?? 0, event.data)
      }

      const chunks: Blob[] = []

      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data)
      }

      recorder.onstart = () => {
        recording.startedAt = performance.now()
        performance.mark(`openyap:media-start:${id}`)
      }

      recorder.onstop = () => {
        if (phase === recording) {
          phase = { type: 'idle' }
          release(recording)
          api.captureFailed({ id, error: 'Microphone disconnected' })

          return
        }

        if (recording.peak !== null && !hasAudibleSignal(recording.peak)) {
          if (recording.cancelled) api.captureDiscarded({ id })
          else api.captureFailed({ id, error: 'No audio detected' })

          return
        }

        const blob = new Blob(chunks, { type: recorder.mimeType })

        if (blob.size === 0 || blob.size > maxAudioBytes) {
          api.captureFailed({ id, error: blob.size ? 'Recording too long' : 'No audio captured' })

          return
        }

        void blob
          .arrayBuffer()
          .then((buffer) => {
            api.captureFinished({
              id,
              audio: new Uint8Array(buffer),
              mimeType: 'audio/webm;codecs=opus',
            })
          })
          .catch(() => {
            api.captureFailed({ id, error: 'Audio capture failed' })
          })
      }

      recorder.onerror = () => {
        if (phase !== recording) return

        stop(true)
        api.captureFailed({ id, error: 'Audio capture failed' })
      }

      function meter(): void {
        analyser.getByteFrequencyData(samples)

        for (let index = 0; index < barCount; index++) {
          const low = Math.floor(
            (80 * 100 ** (index / barCount) * analyser.fftSize) / recording.context.sampleRate,
          )

          const high = Math.min(
            samples.length,
            Math.ceil(
              (80 * 100 ** ((index + 1) / barCount) * analyser.fftSize) /
                recording.context.sampleRate,
            ),
          )

          let peak = 0

          for (let bin = low; bin < high; bin++) peak = Math.max(peak, samples[bin] ?? 0)
          const target = peak / 255
          const previous = levels[index] ?? 0

          levels[index] = previous + (target - previous) * (target > previous ? 0.7 : 0.14)
        }

        onLevels(levels)
        recording.frame = requestAnimationFrame(meter)
      }

      phase = recording
      recorder.start()
      meter()
      if (acquiring.command === 'stop') stop(false)
    } catch (error) {
      stream?.getTracks().forEach((track) => {
        track.stop()
      })

      if (context) void context.close()
      if (phase !== acquiring && !(phase.type === 'recording' && phase.id === id)) return

      phase = { type: 'idle' }

      const blocked =
        error instanceof DOMException &&
        (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError')

      api.captureFailed({ id, error: blocked ? 'Microphone blocked' : 'Microphone unavailable' })
    }
  }

  return {
    command(command: CaptureCommand): void {
      if (command.type === 'start') {
        clearTimeout(heldCue)

        const { id } = command

        if (command.cue === 'now') play('start')
        else
          heldCue = setTimeout(() => {
            if (phase.type !== 'idle' && phase.id === id) play('start')
          }, holdCancelMs)

        void start(id)
      } else if (phase.type !== 'idle' && phase.id === command.id) {
        clearTimeout(heldCue)

        if (command.type === 'stop') {
          if (!(phase.type === 'acquiring' && phase.command === 'stop')) play('stop')

          stop(false)

          return
        }

        const kept =
          command.keep &&
          phase.type === 'recording' &&
          phase.startedAt !== null &&
          performance.now() - phase.startedAt >= minKeptMs

        if (phase.type === 'recording') phase.cancelled = true

        stop(!kept)
        if (command.keep && !kept) api.captureDiscarded({ id: command.id })
      }
    },
    dispose(): void {
      clearTimeout(heldCue)
      stop(true)
    },
  }
}
