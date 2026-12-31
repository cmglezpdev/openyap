import { useCallback, useEffect, useRef, useState } from 'react'
import { openMicrophone } from '@renderer/microphone/microphone'
import { hasAudibleSignal, peakLevel } from '@renderer/pill/audio-level'
import { useSettings } from '@/settings/settings-context'

export type Dictation =
  | { type: 'idle'; error: string }
  | { type: 'starting' }
  | { type: 'recording'; seconds: number; analyser: AnalyserNode }
  | { type: 'reading' }

type Recording = {
  stream?: MediaStream
  context?: AudioContext
  recorder?: MediaRecorder
  timer?: ReturnType<typeof setInterval>
}

const mimeType = 'audio/webm;codecs=opus'

function release(recording: Recording) {
  const { stream, context, recorder, timer } = recording

  recording.context = undefined
  clearInterval(timer)

  if (recorder) {
    recorder.ondataavailable = null
    recorder.onstop = null
    if (recorder.state !== 'inactive') recorder.stop()
  }

  for (const track of stream?.getTracks() ?? []) track.stop()

  void context?.close()
}

const idle = (error = ''): Dictation => ({ type: 'idle', error })

/** Records in this window and transcribes with the speech model. Nothing is pasted or kept. */
export function useDictation({
  active,
  onText,
}: {
  active: boolean
  onText: (text: string) => void
}) {
  const { settings } = useSettings()
  const [state, setState] = useState<Dictation>(idle)
  // Work that started for another value of this ref has been cancelled.
  const current = useRef<Recording | null>(null)
  const deliver = useRef(onText)

  useEffect(() => {
    deliver.current = onText
  })

  const cancel = useCallback(() => {
    if (!current.current) return

    release(current.current)
    current.current = null
    setState(idle())
  }, [])

  useEffect(() => {
    if (!active) return

    const hidden = () => {
      if (document.hidden) cancel()
    }

    document.addEventListener('visibilitychange', hidden)

    return () => {
      document.removeEventListener('visibilitychange', hidden)
      cancel()
    }
  }, [active, cancel])

  async function start(): Promise<void> {
    if (current.current) return

    const recording: Recording = {}

    current.current = recording
    setState({ type: 'starting' })

    const fail = (error: string) => {
      release(recording)
      if (current.current !== recording) return

      current.current = null
      setState(idle(error))
    }

    try {
      const stream = await openMicrophone(settings?.microphone ?? null)

      recording.stream = stream
      // Cancelled while the system asked for the microphone.
      if (current.current !== recording) return release(recording)

      const context = new AudioContext()
      const source = context.createMediaStreamSource(stream)
      const analyser = context.createAnalyser()
      const meter = context.createAnalyser()

      recording.context = context
      analyser.fftSize = 1024
      analyser.smoothingTimeConstant = 0.4
      // Longer than the timer period, so no sound is missed.
      meter.fftSize = 8192
      source.connect(analyser)
      source.connect(meter)

      const recorder = new MediaRecorder(stream, { mimeType })
      const chunks: Blob[] = []
      const samples = new Float32Array(meter.fftSize)
      const began = performance.now()
      let peak = 0

      recording.recorder = recorder

      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data)
      }

      recorder.onerror = () => fail('The recording failed')

      recorder.onstop = () => {
        release(recording)
        if (!hasAudibleSignal(peak)) return fail('No sound was recorded')

        setState({ type: 'reading' })

        void new Blob(chunks, { type: mimeType })
          .arrayBuffer()
          .then((buffer) => window.openyapApp.transcribeSample({ audio: new Uint8Array(buffer) }))
          .catch(() => ({ ok: false as const, error: 'Could not transcribe the recording' }))
          .then((reply) => {
            if (current.current !== recording) return
            if (!reply.ok) return fail(reply.error)
            if (!reply.value.text.trim()) return fail('The speech model heard no words')

            current.current = null
            setState(idle())
            deliver.current(reply.value.text.trim())
          })
      }

      const tick = () => {
        meter.getFloatTimeDomainData(samples)
        peak = Math.max(peak, peakLevel(samples))

        const seconds = Math.floor((performance.now() - began) / 1000)

        setState((now) =>
          now.type === 'recording' && now.seconds === seconds
            ? now
            : { type: 'recording', seconds, analyser },
        )
      }

      recorder.start()
      tick()
      recording.timer = setInterval(tick, 100)
    } catch (error) {
      const blocked = error instanceof DOMException && error.name === 'NotAllowedError'

      fail(
        blocked
          ? 'The microphone is blocked. Allow OpenYap in System Settings, Privacy & Security, Microphone.'
          : 'The microphone is not available',
      )
    }
  }

  return {
    state,
    start,
    cancel,
    stop() {
      const recorder = current.current?.recorder

      if (recorder?.state === 'recording') recorder.stop()
    },
  }
}
