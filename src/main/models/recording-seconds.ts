import { readWebm } from './webm'

export function recordingSeconds(audio: Uint8Array): number | null {
  const last = readWebm(audio)?.packets.at(-1)

  if (!last) return null

  const seconds = last.start + last.duration

  return Number.isFinite(seconds) && seconds > 0 ? seconds : null
}
