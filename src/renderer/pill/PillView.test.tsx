import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { intents } from '@shared/ipc'
import type { Session } from '@shared/session'
import { PillView } from './PillView'
import { presentationOf, processingLabels } from '@shared/pill'

const id = intents.captureFailed.parse({
  id: '00000000-0000-4000-8000-000000000001',
  error: 'test',
}).id

const base = {
  id,
  seq: 1,
  startedAt: 10,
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
  configured: true,
  onHover() {},
  onToggle() {},
  onCancel() {},
  onDragStart() {},
  onDragMove() {},
  onDragEnd() {},
}

for (const [state, { session, label }] of Object.entries(cases)) {
  test(`pill renders ${state} with the required indicator`, () => {
    const html = renderToStaticMarkup(<PillView sessions={[session]} notice={null} {...actions} />)

    if (label) expect(html).toContain(`aria-label="Session 1: ${label}"`)
    else expect(html).not.toContain('data-session-id')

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
      { ...cases.ready.session, seq: 3 },
      { ...cases.cleaning.session, seq: 1 },
    ]),
  ).toEqual({ kind: 'processing', state: 'cleaning', ...processingLabels.cleaning })

  const labels = {
    transcribing: processingLabels.transcribing,
    cleaning: processingLabels.cleaning,
    ready: processingLabels.pasting,
    delivering: processingLabels.pasting,
  }

  for (const [state, label] of Object.entries(labels)) {
    const fixture = Object.values(cases).find((item) => item.session.state === state)

    if (!fixture) throw new Error(`Missing ${state}`)

    expect(presentationOf([fixture.session])).toEqual({ kind: 'processing', state, ...label })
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
      notice={{ kind: 'setup', message: 'Set up a transcription API key in Settings first.' }}
      {...actions}
      configured={false}
    />,
  )

  expect(html).toContain('role="status"')
  expect(html).toContain('Set up a transcription API key in Settings first.')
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

test('processing exposes one accessible label and hides its animated letters and dots', () => {
  for (const session of [cases.transcribing.session, cases.cleaning.session, cases.ready.session]) {
    const presentation = presentationOf([session])

    if (presentation.kind !== 'processing') throw new Error('Missing processing presentation')

    const html = renderToStaticMarkup(<PillView sessions={[session]} notice={null} {...actions} />)

    expect(html).toContain(`role="status" aria-label="${presentation.label}"`)
    expect(html).toContain(`<span aria-hidden="true"><span class="status-letter"`)
    expect(html.match(/class="status-letter"/g)).toHaveLength(presentation.label.length)
    expect(html).toContain('class="working" aria-hidden="true"')
    expect(html).toContain(`width:${presentation.width}px;height:34px`)
    expect(html).not.toContain('…')
  }
})
