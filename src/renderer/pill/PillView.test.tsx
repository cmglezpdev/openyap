import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { intents } from '@shared/ipc'
import type { Session, SessionId } from '@shared/session'
import { PillView } from './PillView'
import { presentationOf, processingLabels } from '@shared/pill'
import type { DoneSummary } from '@shared/pill'

const id = intents.captureFailed.parse({
  id: '00000000-0000-4000-8000-000000000001',
  error: 'test',
}).id

const base = {
  id,
  seq: 1,
  startedAt: 10,
  stoppedAt: 12_010,
  audioPath: 'one.webm',
  rawText: 'raw',
  finalText: 'final',
  cleanupError: null,
}

const cases: Record<Session['state'], { session: Session; label: string | null }> = {
  recording: { session: { ...base, state: 'recording', startedAt: 0 }, label: 'Recording' },
  transcribing: { session: { ...base, state: 'transcribing' }, label: 'Transcribing' },
  cleaning: { session: { ...base, state: 'cleaning' }, label: 'Cleaning' },
  ready: { session: { ...base, state: 'ready' }, label: 'Ready' },
  delivering: { session: { ...base, state: 'delivering' }, label: 'Delivering' },
  delivered: {
    session: {
      ...base,
      state: 'delivered',
      target: { bundleId: 'test.app', appName: 'Test', windowTitle: null, project: null },
    },
    label: null,
  },
  cancelled: { session: { ...base, state: 'cancelled' }, label: null },
  failed: {
    session: { ...base, state: 'failed', error: 'offline', step: 'transcribing' },
    label: null,
  },
}

const actions = {
  hidden: false,
  configured: true,
  onHover() {},
  onToggle() {},
  onCancel() {},
  onDragStart() {},
  onDragMove() {},
  onDragEnd() {},
}

for (const [state, { session, label }] of Object.entries(cases)) {
  if (!label) continue

  test(`pill renders ${state} with the required indicator`, () => {
    const html = renderToStaticMarkup(<PillView sessions={[session]} notice={null} {...actions} />)

    expect(html).toContain(`aria-label="Session 1: ${label}"`)

    expect((html.match(/class="audio-bar"/g) ?? []).length).toBe(state === 'recording' ? 10 : 0)
  })
}

test('pill shows one indicator per session in flight and a visible permission failure', () => {
  const sessions = [
    cases.recording.session,
    {
      ...cases.transcribing.session,
      id: intents.captureFailed.parse({ id: '00000000-0000-4000-8000-000000000002', error: 'test' })
        .id,
      seq: 2,
    },
    cases.delivered.session,
  ]

  const html = renderToStaticMarkup(<PillView sessions={sessions} notice={null} {...actions} />)

  expect(html.match(/data-session-id/g)).toHaveLength(2)

  const blocked = renderToStaticMarkup(
    <PillView
      sessions={[]}
      notice={{ kind: 'error', message: 'Microphone blocked' }}
      {...actions}
    />,
  )

  expect(blocked).toContain('Microphone blocked')
  expect(blocked).not.toContain('data-session-id')
})

test('presentation is idle for terminal sessions and gives recording priority over older processing', () => {
  expect(presentationOf([])).toEqual({ kind: 'idle' })

  expect(
    presentationOf([cases.delivered.session, cases.cancelled.session, cases.failed.session]),
  ).toEqual({ kind: 'idle' })

  expect(
    presentationOf([
      { ...cases.transcribing.session, seq: 1 },
      { ...cases.recording.session, seq: 2 },
    ]),
  ).toEqual({ kind: 'recording', id })
})

test('presentation labels the oldest processing session by sequence rather than array order', () => {
  expect(
    presentationOf([
      { ...cases.ready.session, id: 'ready' as SessionId, seq: 3 },
      { ...cases.cleaning.session, id: 'cleaning' as SessionId, seq: 1 },
    ]),
  ).toEqual({ kind: 'processing', id: 'cleaning', state: 'cleaning', ...processingLabels.cleaning })

  const labels = {
    transcribing: processingLabels.transcribing,
    cleaning: processingLabels.cleaning,
    ready: processingLabels.pasting,
    delivering: processingLabels.pasting,
  }

  for (const [state, label] of Object.entries(labels)) {
    const fixture = Object.values(cases).find((item) => item.session.state === state)

    if (!fixture) throw new Error(`Missing ${state}`)

    expect(presentationOf([fixture.session])).toEqual({
      kind: 'processing',
      id: fixture.session.id,
      state,
      ...label,
    })
  }
})

test('an unconfigured pill has a disabled look', () => {
  const html = renderToStaticMarkup(
    <PillView sessions={[]} notice={null} {...actions} configured={false} />,
  )

  expect(html).toContain('idle disabled')
  expect(html).toContain('aria-disabled="true"')
  expect(html).not.toContain('pill-notice')
})

test('the setup popup shows the setup hint without an Error title', () => {
  const html = renderToStaticMarkup(
    <PillView
      sessions={[]}
      notice={{ kind: 'setup', message: 'Choose a speech to text model first.' }}
      {...actions}
      configured={false}
    />,
  )

  expect(html).toContain('role="status"')
  expect(html).toContain('Choose a speech to text model first.')
  expect(html).not.toContain('aria-label="Error"')
})

test('the error popup marks the reason as an error', () => {
  const html = renderToStaticMarkup(
    <PillView
      sessions={[]}
      notice={{ kind: 'error', message: 'Provider unavailable' }}
      {...actions}
    />,
  )

  expect(html).toContain('role="alert"')
  expect(html).toContain('aria-label="Error"')
  expect(html).toContain('<p>Provider unavailable</p>')
  expect(html).not.toContain('blocked-content')
})

test('an error notice starts collapsed and a setup hint shows in full', () => {
  const error = renderToStaticMarkup(
    <PillView sessions={[]} notice={{ kind: 'error', message: 'a long reason' }} {...actions} />,
  )

  const setup = renderToStaticMarkup(
    <PillView sessions={[]} notice={{ kind: 'setup', message: 'Set up a key.' }} {...actions} />,
  )

  expect(error).toContain('data-expanded="false"')
  expect(error).not.toContain('notice-more')
  expect(setup).toContain('data-expanded="true"')
})

const notchPlacement = {
  kind: 'notch',
  layout: 'corner',
  camera: { left: 110, width: 220, height: 38 },
} as const

test('notch idle is invisible even when hidden was not supplied by main yet', () => {
  const html = renderToStaticMarkup(
    <PillView sessions={[]} notice={null} placement={notchPlacement} {...actions} />,
  )

  expect(html).toContain('data-hidden="true"')
  expect(html).toContain('aria-hidden="true"')
  expect(html).not.toContain('Start recording')
  expect(html).not.toContain('idle-dots')
  expect(html).not.toContain('<canvas')
})

test('notch shows one dot per session in flight below the island', () => {
  const sessions = [
    cases.recording.session,
    {
      ...cases.transcribing.session,
      id: intents.captureFailed.parse({ id: '00000000-0000-4000-8000-000000000002', error: 'test' })
        .id,
      seq: 2,
    },
    cases.delivered.session,
  ]

  const html = renderToStaticMarkup(
    <PillView sessions={sessions} notice={null} placement={notchPlacement} {...actions} />,
  )

  expect(html.indexOf('session-dots')).toBeGreaterThan(html.indexOf('notch-drawer'))
  expect(html).toContain('aria-label="Session 1: Recording"')
  expect(html).toContain('aria-label="Session 2: Transcribing"')
  expect(html.match(/data-session-id/g)).toHaveLength(2)
})

test.each(['corner', 'wide'] as const)(
  'notch %s recording has a tape, elapsed time, and both recording controls',
  (layout) => {
    const html = renderToStaticMarkup(
      <PillView
        sessions={[cases.recording.session]}
        notice={null}
        placement={{ ...notchPlacement, layout }}
        {...actions}
      />,
    )

    expect(html).toContain('data-hidden="false"')
    expect(html).toContain('Live microphone audio tape')
    expect(html).toContain('aria-label="Recording"')
    expect(html).toContain('aria-label="Recording duration"')
    expect(html).toContain('0:00')
    expect(html).toContain('aria-label="Cancel recording"')
    expect(html).toContain('aria-label="Confirm recording"')
    expect(html).toContain(`data-behind-camera="${layout === 'wide'}"`)
    expect(html).not.toContain('capsule')
  },
)

test.each([
  ['transcribing', 'Transcribing'],
  ['cleaning', 'Cleaning up'],
  ['delivering', 'Pasting'],
] as const)(
  'notch %s shows its status with working dots on the left and the recording length on the right',
  (state, label) => {
    const html = renderToStaticMarkup(
      <PillView
        sessions={[cases[state].session]}
        notice={null}
        placement={notchPlacement}
        {...actions}
      />,
    )

    expect(html).toMatch(
      new RegExp(
        `notch-left"><div class="notch-content"><span class="notch-status" role="status">${label}</span><span class="working"`,
      ),
    )

    expect(html).toMatch(
      /notch-right"><div class="notch-content"><span class="notch-elapsed" aria-label="Recording duration">0:12<\/span><\/div>/,
    )

    expect(html).not.toContain('Confirm recording')
    expect(html).not.toContain('<canvas')
  },
)

test.each(['error', 'setup'] as const)(
  'notch %s notice reveals the island and grows below the camera',
  (kind) => {
    const html = renderToStaticMarkup(
      <PillView
        sessions={[]}
        notice={{ kind, message: 'Choose a speech to text model first.' }}
        placement={notchPlacement}
        {...actions}
      />,
    )

    expect(html).toContain('data-hidden="false"')
    expect(html).toContain('Choose a speech to text model first.')
    expect(html).toContain(`role="${kind === 'error' ? 'alert' : 'status'}"`)
    expect(html).toContain(`data-expanded="${kind === 'setup'}"`)
    expect(html).toContain(`>${kind === 'error' ? 'Failed' : 'Setup'}</span>`)
    expect(html.match(/aria-label="Error"/g)?.length ?? 0).toBe(kind === 'error' ? 1 : 0)
    expect(html).toContain('max-width:440px')
    expect(html).not.toContain('idle-dots')
  },
)

test.each([
  ['corner', 220],
  ['wide', 300],
] as const)('notch %s without a camera renders a fixed %s point strip', (layout, width) => {
  const html = renderToStaticMarkup(
    <PillView
      sessions={[cases.recording.session]}
      notice={null}
      placement={{ kind: 'notch', layout, camera: null }}
      {...actions}
    />,
  )

  expect(html).toContain(`class="notch-shape" style="width:${width}px"`)
  expect(html).toContain('style="height:34px;--camera:0px')
})

test.each([
  [{ left: 110, width: 220, height: 38 }, '220px'],
  [null, '24px'],
] as const)('a hidden notch island folds into the camera %j and has no height', (camera, width) => {
  const html = renderToStaticMarkup(
    <PillView
      sessions={[]}
      notice={null}
      placement={{ kind: 'notch', layout: 'wide', camera }}
      {...actions}
    />,
  )

  expect(html).toContain('class="notch-surface" data-hidden="true"')
  expect(html).toContain(`class="notch-shape" style="width:${width}"`)
  expect(html).toContain('style="height:0;--camera:')
})

const summary: DoneSummary = { words: 12345, costUsd: 0.034 }

for (const layout of ['corner', 'wide'] as const) {
  for (const hasCamera of [false, true]) {
    test(`notch ${layout} summary with camera ${hasCamera} stays in its wings`, () => {
      const wing = layout === 'corner' ? 110 : 150
      const camera = hasCamera ? { left: wing, width: 220, height: 38 } : null

      const html = renderToStaticMarkup(
        <PillView
          sessions={[cases.delivered.session]}
          notice={null}
          summary={summary}
          placement={{ kind: 'notch', layout, camera }}
          {...actions}
        />,
      )

      expect(html).toContain('data-hidden="false"')
      expect(html).toContain('aria-label="Pasted dictation summary"')

      expect(html).toMatch(
        /notch-left"><div class="notch-content"><span class="notch-done"><svg[^]*<\/svg><span class="notch-text">12.3K words</,
      )

      expect(html).toMatch(
        /notch-right"><div class="notch-content"><span class="notch-summary">3.4¢</,
      )

      expect(html).toContain(`--camera:${hasCamera ? 220 : 0}px;--text-room:124px`)
      expect(html).not.toContain('Confirm recording')
      expect(html).not.toContain('<canvas')
    })
  }
}

test.each([
  [{ words: 1, costUsd: 0 }, '1 word', '0¢'],
  [{ words: null, costUsd: 0.0021 }, 'Pasted', '0.21¢'],
  [{ words: 250, costUsd: null }, '250 words', ''],
  [{ words: null, costUsd: null }, 'Pasted', ''],
] satisfies [DoneSummary, string, string][])(
  'notch summary %j omits unknown parts',
  (summary, left, right) => {
    const html = renderToStaticMarkup(
      <PillView
        sessions={[]}
        notice={null}
        summary={summary}
        placement={notchPlacement}
        {...actions}
      />,
    )

    expect(html).toContain('data-hidden="false"')
    expect(html).toContain(`class="notch-text">${left}</span>`)
    if (right) expect(html).toContain(`class="notch-summary">${right}</span>`)
    else expect(html).not.toContain('notch-summary')

    expect(html).not.toContain('null')
  },
)

test('a notch summary leaves notices visible below the row', () => {
  const html = renderToStaticMarkup(
    <PillView
      sessions={[]}
      summary={summary}
      notice={{ kind: 'error', message: 'Cleanup was unavailable' }}
      placement={notchPlacement}
      {...actions}
    />,
  )

  expect(html).toContain('12.3K words')
  expect(html).toContain('3.4¢')
  expect(html).toContain('role="alert"')
  expect(html).toContain('Cleanup was unavailable')
})

test.each(['recording', 'transcribing'] as const)(
  'notch %s takes precedence over a summary',
  (state) => {
    const html = renderToStaticMarkup(
      <PillView
        sessions={[cases[state].session]}
        summary={summary}
        notice={null}
        placement={notchPlacement}
        {...actions}
      />,
    )

    expect(html).not.toContain('Pasted')
    expect(html).not.toContain('12.3K words')
    expect(html).toContain(state === 'recording' ? 'Confirm recording' : 'Transcribing')
  },
)

test('the floating pill does not render a done summary', () => {
  const html = renderToStaticMarkup(
    <PillView sessions={[]} summary={summary} notice={null} {...actions} />,
  )

  expect(html).not.toContain('Pasted')
  expect(html).not.toContain('12.3K words')
  expect(html).toContain('Start recording')
})
