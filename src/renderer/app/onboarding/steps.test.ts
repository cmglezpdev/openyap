import { expect, test } from 'vitest'
import { keyRef } from '@shared/settings'
import type { SettingsView } from '@shared/app-ipc'
import { stepStatuses } from './steps'

const ref = keyRef.parse('11111111-1111-4111-8111-111111111111')

const key: SettingsView['keys'][number] = {
  ref,
  name: 'Personal',
  baseUrl: null,
  createdAt: null,
  lastFour: '1234',
  binding: { provider: 'gateway' },
}

const model = { provider: 'gateway', baseUrl: null, keyRef: ref, model: 'whisper-1' } as const

const initial: Parameters<typeof stepStatuses>[0] = {
  microphone: 'not-determined',
  accessibility: 'denied',
  waiting: { microphone: false, accessibility: false },
  text: '',
  settings: { keys: [], models: { transcription: null, cleanup: null } },
}

test('a fresh setup requires a key and speech model and locks the dictation', () => {
  expect(stepStatuses(initial)).toMatchObject({
    microphone: 'Not asked',
    accessibility: 'Denied',
    key: 'Required',
    models: 'Required',
    try: 'Locked',
  })
})

test('live grants override waiting; denial and restriction remain visible', () => {
  expect(
    stepStatuses({ ...initial, waiting: { microphone: true, accessibility: false } }).microphone,
  ).toBe('Waiting')

  expect(
    stepStatuses({
      ...initial,
      microphone: 'granted',
      waiting: { microphone: true, accessibility: false },
    }).microphone,
  ).toBe('Done')

  for (const microphone of ['denied', 'restricted'] as const)
    expect(stepStatuses({ ...initial, microphone }).microphone).toBe('Denied')

  expect(
    stepStatuses({ ...initial, waiting: { microphone: false, accessibility: true } }).accessibility,
  ).toBe('Waiting')

  expect(
    stepStatuses({
      ...initial,
      accessibility: 'granted',
      waiting: { microphone: false, accessibility: true },
    }).accessibility,
  ).toBe('Done')
})

test('both waits show at once', () => {
  expect(
    stepStatuses({ ...initial, waiting: { microphone: true, accessibility: true } }),
  ).toMatchObject({ microphone: 'Waiting', accessibility: 'Waiting' })
})

test('key and transcription are both required; cleanup and permissions do not block trying', () => {
  const settings = { keys: [key], models: { transcription: model, cleanup: null } }

  expect(stepStatuses({ ...initial, settings })).toMatchObject({
    key: 'Done',
    models: 'Done',
    try: 'Not asked',
  })

  expect(stepStatuses({ ...initial, settings, text: 'My words' }).try).toBe('Done')
  expect(stepStatuses({ ...initial, settings: { ...settings, keys: [] } }).try).toBe('Locked')

  expect(
    stepStatuses({
      ...initial,
      settings: { ...settings, models: { transcription: null, cleanup: model } },
    }).try,
  ).toBe('Locked')
})
