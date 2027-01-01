import { z } from 'zod'
import type { UsageRecord } from './usage'
import type { Session, SessionId } from './session'

export const pillDock = z.enum(['left', 'center', 'right', 'notch'])
export const notchLayout = z.enum(['corner', 'wide'])
export type NotchLayout = z.infer<typeof notchLayout>

export type DoneSummary = { words: number | null; costUsd: number | null }

// Words count the text that was pasted. A cleanup reply that was rejected still costs money, but the
// raw transcript went out in its place.
export function doneSummary(
  records: readonly Pick<UsageRecord, 'kind' | 'words' | 'costUsd'>[],
  { cleaned }: { cleaned: boolean },
): DoneSummary {
  const transcription = records.find((record) => record.kind === 'transcription')
  const cleanup = cleaned ? records.find((record) => record.kind === 'cleanup') : undefined

  return {
    words: (cleanup ?? transcription)?.words ?? null,
    costUsd:
      records.length === 0 || records.some((record) => record.costUsd === null)
        ? null
        : records.reduce((sum, record) => sum + (record.costUsd ?? 0), 0),
  }
}

export type Notch = { displayId: number; left: number; width: number; height: number }

export type PillPlacement =
  | { kind: 'floating' }
  | {
      kind: 'notch'
      layout: NotchLayout
      camera: { left: number; width: number; height: number } | null
    }

// Without a camera, the island is a strip of both wings.
export const notchLayouts = {
  corner: { wing: 110, tapeBehindCamera: false },
  wide: { wing: 150, tapeBehindCamera: true },
} satisfies Record<NotchLayout, { wing: number; tapeBehindCamera: boolean }>

// A done summary may widen either layout to Wide's wings, so its text stays whole.
export const notchWing = (layout: NotchLayout, summary: boolean): number =>
  summary ? notchLayouts.wide.wing : notchLayouts[layout].wing

export const notchStripHeight = 34
// The outward curve at each top corner of the island.
export const notchFillet = 8
// A ten-line notice can overshoot its 178-point growth by 29 points during the spring.
export const notchAnimationMargin = 32

export const notchIslandWidth = (placement: Extract<PillPlacement, { kind: 'notch' }>): number =>
  (placement.camera?.width ?? 0) + 2 * notchLayouts[placement.layout].wing

export function notchContentHeight(
  placement: Extract<PillPlacement, { kind: 'notch' }>,
  notice: PillNotice | null,
  hovered: boolean,
): number {
  return (
    (placement.camera?.height ?? notchStripHeight) +
    (notice
      ? noticeHeight(notice, noticeExpanded(notice, hovered), notchIslandWidth(placement))
      : 0)
  )
}

export const pillNotice = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('error'), message: z.string() }).strict(),
  z.object({ kind: z.literal('setup'), message: z.string() }).strict(),
])

export type PillNotice = z.infer<typeof pillNotice>
export const noticeWidth = 320

const noticeLineHeight = 16
const noticeChrome = 18
const noticeExpandedLines = 10

// A conservative estimate: 28 characters fit on a line even in wide capitals, so the window is
// never shorter than the text. Real text takes fewer lines and the extra room stays transparent.
const noticeCharsPerLine = 28

const noticeLines = (message: string, width: number): number =>
  message
    .split('\n')
    .reduce(
      (lines, line) =>
        lines +
        Math.max(
          1,
          Math.ceil(line.length / Math.min(noticeCharsPerLine, Math.floor((width - 44) / 10))),
        ),
      0,
    )

// A setup hint is short and always shows in full. An error shows one line until the pointer is over
// the pill, then up to ten lines, and scrolls past that.
export const noticeExpanded = (notice: PillNotice, hovered: boolean): boolean =>
  notice.kind === 'setup' || hovered

// The tallest the text may grow. The notice scrolls past it, so it never outgrows the window.
export const noticeTextHeight = (
  notice: PillNotice,
  expanded: boolean,
  width = noticeWidth,
): number =>
  (expanded ? Math.min(noticeExpandedLines, noticeLines(notice.message, width)) : 1) *
  noticeLineHeight

export const noticeHeight = (notice: PillNotice, expanded: boolean, width = noticeWidth): number =>
  noticeTextHeight(notice, expanded, width) + noticeChrome

// Electron Chromium on macOS: inline letter spans at 500 13px with the capsule font stack
// measure 77.203125 / 73.4296875 / 46.1171875px (verify driver: pill-layout). Add 15px
// dots, 2.5px gap, and 28px margins, rounding up to Chromium's 1/64px layout unit.
export const processingLabels = {
  transcribing: { label: 'Transcribing', width: 122.703125 },
  cleaning: { label: 'Cleaning up', width: 118.9375 },
  pasting: { label: 'Pasting', width: 91.625 },
}

type ProcessingLabel = (typeof processingLabels)[keyof typeof processingLabels]

type Indicator = { label: string; style: string } & (
  { kind: 'idle' | 'recording' } | { kind: 'processing'; status: ProcessingLabel }
)

export const indicators: Record<Session['state'], Indicator> = {
  recording: { label: 'Recording', style: 'recording', kind: 'recording' },
  transcribing: {
    label: 'Transcribing',
    status: processingLabels.transcribing,
    style: 'processing',
    kind: 'processing',
  },
  cleaning: {
    label: 'Cleaning',
    status: processingLabels.cleaning,
    style: 'processing',
    kind: 'processing',
  },
  ready: { label: 'Ready', status: processingLabels.pasting, style: 'ready', kind: 'processing' },
  delivering: {
    label: 'Delivering',
    status: processingLabels.pasting,
    style: 'ready',
    kind: 'processing',
  },
  delivered: { label: 'Delivered', style: '', kind: 'idle' },
  keeping: { label: 'Cancelled', style: '', kind: 'idle' },
  cancelled: { label: 'Cancelled', style: '', kind: 'idle' },
  failed: { label: 'Failed', style: '', kind: 'idle' },
}

export type Presentation =
  | { kind: 'idle' }
  | { kind: 'recording'; id: SessionId }
  | ({ kind: 'processing'; id: SessionId; state: Session['state'] } & ProcessingLabel)

export function presentationOf(sessions: readonly Session[]): Presentation {
  const active = sessions.filter((session) => indicators[session.state].kind !== 'idle')
  const recording = active.find((session) => indicators[session.state].kind === 'recording')

  if (recording) return { kind: 'recording', id: recording.id }

  const oldest = active.reduce<Session | undefined>(
    (first, session) => (!first || session.seq < first.seq ? session : first),
    undefined,
  )

  const indicator = oldest && indicators[oldest.state]

  return oldest && indicator?.kind === 'processing'
    ? { kind: 'processing', id: oldest.id, state: oldest.state, ...indicator.status }
    : { kind: 'idle' }
}

const capsuleHeights = { idle: 30, recording: 36, processing: 34 }

export function capsuleSize(presentation: Presentation) {
  return {
    width:
      presentation.kind === 'processing'
        ? presentation.width
        : presentation.kind === 'recording'
          ? 128
          : 104,
    height: capsuleHeights[presentation.kind],
  }
}

// The widest size change is 36.375px (recording to Pasting); spring overshoot adds 2.97px
// per side. Idle hover adds 3.64px and the soft shadow reaches about 10px.
export const windowMargin = 12
export const sizeTransitionMs = 520

const sessionDotsRow = 8

export function pillWindowSize(
  presentation: Presentation,
  notice: PillNotice | null = null,
  hovered = false,
) {
  const capsule = capsuleSize(presentation)

  return {
    width:
      Math.ceil(notice ? Math.max(noticeWidth, capsule.width) : capsule.width) + 2 * windowMargin,
    height:
      capsule.height +
      2 * windowMargin +
      (presentation.kind === 'idle' ? 0 : sessionDotsRow) +
      (notice ? noticeHeight(notice, noticeExpanded(notice, hovered)) + 4 : 0),
  }
}

export const barCount = 10
