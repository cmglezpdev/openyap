import { z } from 'zod'
import type { Microphone } from './microphone'
import type { RecordingSound } from './sounds'
import type { DoneSummary, PillNotice, PillPlacement } from './pill'
import { sessionId } from './session'
import type { Session, SessionId } from './session'

export type StartCue = 'now' | 'after-hold'

export type CaptureCommand =
  | { type: 'start'; id: SessionId; cue: StartCue }
  | { type: 'stop'; id: SessionId }
  | { type: 'cancel'; id: SessionId; keep: boolean }

export const maxAudioBytes = 100 * 1024 * 1024

const intentLimits = {
  errorLength: 2000,
  /** The farthest one drag event may move the pill, in points on each axis. */
  dragDistance: 20_000,
} as const

export const intents = {
  toggle: z.undefined(),
  hover: z.boolean(),
  cancel: z.undefined(),
  captureFinished: z
    .object({
      id: sessionId,
      audio: z
        .instanceof(Uint8Array)
        .refine((bytes) => bytes.byteLength > 0 && bytes.byteLength <= maxAudioBytes),
      mimeType: z.literal('audio/webm;codecs=opus'),
    })
    .strict(),
  /** Answers a cancel that keeps the audio when the recording held nothing worth keeping. */
  captureDiscarded: z.object({ id: sessionId }).strict(),
  captureFailed: z
    .object({ id: sessionId, error: z.string().min(1).max(intentLimits.errorLength) })
    .strict(),
  dragStart: z.undefined(),
  dragMove: z
    .object({
      dx: z.number().finite().min(-intentLimits.dragDistance).max(intentLimits.dragDistance),
      dy: z.number().finite().min(-intentLimits.dragDistance).max(intentLimits.dragDistance),
    })
    .strict(),
  dragEnd: z.undefined(),
  loaded: z.undefined(),
}

export type Intent = keyof typeof intents
export type Payload<K extends Intent> = z.infer<(typeof intents)[K]>

export type PillEvents = {
  captureCommand: CaptureCommand
  sessions: readonly Session[]
  summary: DoneSummary | null
  notice: PillNotice | null
  placement: PillPlacement
  hidden: boolean
  configured: boolean
  microphone: Microphone
  recordingSound: RecordingSound
}

export type OpenYap = {
  [K in Intent]: (...args: Payload<K> extends undefined ? [] : [payload: Payload<K>]) => void
} & {
  [K in keyof PillEvents as `on${Capitalize<K>}`]: (
    listener: (payload: PillEvents[K]) => void,
  ) => () => void
}

export type CaptureFinished = Payload<'captureFinished'>
export type CaptureFailed = Payload<'captureFailed'>
export type CaptureDiscarded = Payload<'captureDiscarded'>
export const channel = (name: Intent | keyof PillEvents): string => `openyap:${name}`
