import { z } from 'zod'

export const recordingSound = z.enum(['felt', 'felt-duo', 'thock', 'pop', 'tick', 'off'])
export type RecordingSound = z.infer<typeof recordingSound>
export const defaultRecordingSound: RecordingSound = 'felt'
export const recordingSoundLabels: Record<RecordingSound, string> = {
  felt: 'Felt', 'felt-duo': 'Felt duo', thock: 'Thock', pop: 'Pop', tick: 'Tick', off: 'Off',
}
export type SoundCue = 'start' | 'stop'
