import type { CaptureCommand, OpenYap } from '../../shared/ipc'
import type { SessionId } from '../../shared/session'

type Recording = {
  type: 'recording'
  id: SessionId
  recorder: MediaRecorder
  stream: MediaStream
  context: AudioContext
  frame: number
}
type Phase =
  | { type: 'idle' }
  | { type: 'acquiring'; id: SessionId; command: 'start' | 'stop' }
  | Recording

export function createCapture(api: Pick<OpenYap, 'captureFinished' | 'captureFailed'>, onLevel: (level: number) => void) {
  let phase: Phase = { type: 'idle' }

  function release(recording: Recording): void {
    cancelAnimationFrame(recording.frame)
    recording.stream.getTracks().forEach(track => { track.stop() })
    void recording.context.close()
    onLevel(0)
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
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      if (phase !== acquiring) {
        stream.getTracks().forEach(track => { track.stop() })
        return
      }
      const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' })
      context = new AudioContext()
      const analyser = context.createAnalyser()
      analyser.fftSize = 256
      context.createMediaStreamSource(stream).connect(analyser)
      const samples = new Uint8Array(analyser.fftSize)
      const recording: Recording = { type: 'recording', id, recorder, stream, context, frame: 0 }
      const chunks: Blob[] = []
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
      recorder.onstart = () => { performance.mark(`openyap:media-start:${id}`) }
      recorder.onstop = () => {
        void new Blob(chunks, { type: recorder.mimeType }).arrayBuffer().then(buffer => {
          api.captureFinished({ id, audio: new Uint8Array(buffer), mimeType: 'audio/webm;codecs=opus' })
        }).catch(() => { api.captureFailed({ id, error: 'Audio capture failed' }) })
      }
      recorder.onerror = () => {
        if (phase !== recording) return
        stop(true)
        api.captureFailed({ id, error: 'Audio capture failed' })
      }
      function meter(): void {
        analyser.getByteTimeDomainData(samples)
        const power = samples.reduce((sum, sample) => sum + ((sample - 128) / 128) ** 2, 0) / samples.length
        onLevel(Math.min(1, Math.sqrt(power) * 4))
        recording.frame = requestAnimationFrame(meter)
      }
      phase = recording
      recorder.start()
      meter()
      if (acquiring.command === 'stop') stop(false)
    } catch (error) {
      stream?.getTracks().forEach(track => { track.stop() })
      if (context) void context.close()
      if (phase !== acquiring && !(phase.type === 'recording' && phase.id === id)) return
      phase = { type: 'idle' }
      const blocked = error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError')
      api.captureFailed({ id, error: blocked ? 'Microphone blocked' : 'Microphone unavailable' })
    }
  }

  return {
    command(command: CaptureCommand): void {
      if (command.type === 'start') {
        void start(command.id)
      } else if (phase.type !== 'idle' && phase.id === command.id) {
        stop(command.type === 'cancel')
      }
    },
    dispose(): void { stop(true) },
  }
}
