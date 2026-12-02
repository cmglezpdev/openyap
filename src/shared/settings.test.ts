import { expect, test } from 'vitest'
import { baseUrl, parseSettings, settingsSchema } from './settings'
import { requests } from './app-ipc'

test('new and legacy settings default to Felt while saved sound choices survive parsing', () => {
  expect(settingsSchema.parse({}).recordingSound).toBe('felt')
  expect(parseSettings('{"pillPosition":{"x":5,"y":9}}').recordingSound).toBe('felt')
  expect(parseSettings('{"recordingSound":"tick"}').recordingSound).toBe('tick')
})

test('the recording sound request rejects unknown sounds and extra fields', () => {
  expect(requests.saveRecordingSound.input.safeParse({ recordingSound: 'off' }).success).toBe(true)

  for (const value of [
    { recordingSound: 'glass' },
    {},
    { recordingSound: 'felt', path: '/tmp/custom.wav' },
  ]) {
    expect(requests.saveRecordingSound.input.safeParse(value).success).toBe(false)
  }
})

test.each([
  'https://example.com/v1',
  'https://192.168.1.2/v1',
  'http://localhost:11434/v1',
  'http://127.0.0.1:9000/v1',
  'http://[::1]:9000/v1',
])('base URLs accept HTTPS and loopback HTTP: %s', (value) => {
  expect(baseUrl.safeParse(value).success).toBe(true)
})

test.each([
  'localhost:11434/v1',
  'http://example.com/v1',
  'http://192.168.1.2/v1',
  'http://localhost.evil.test/v1',
  'https://user:pass@example.com/v1',
  'https://example.com/v1?token=private',
  'https://example.com/v1#fragment',
  'https://example.com/v1?',
  'https://example.com/v1#',
  'file:///tmp/models',
])('base URLs reject unsafe or incomplete URLs: %s', (value) => {
  expect(baseUrl.safeParse(value).success).toBe(false)
})

test('legacy settings gain the gradient theme and pinned sidebar without losing choices', () => {
  const legacy = parseSettings('{"dictionary":["OpenYap"],"recordingSound":"off"}')

  expect(legacy).toMatchObject({
    theme: 'gradient',
    sidebarOpen: true,
    dictionary: ['OpenYap'],
    recordingSound: 'off',
  })

  expect(parseSettings('{"theme":"noise","sidebarOpen":false}')).toMatchObject({
    theme: 'noise',
    sidebarOpen: false,
  })

  expect(requests.saveTheme.input.safeParse({ theme: 'near-black' }).success).toBe(false)
  expect(requests.saveTheme.input.safeParse({ theme: 'graphite', extra: true }).success).toBe(false)
  expect(requests.saveSidebarOpen.input.safeParse({ sidebarOpen: 'false' }).success).toBe(false)
})

test('pill settings preserve legacy positions and default to center and a visible idle pill', () => {
  for (const input of [{}, { pillPosition: null }]) {
    expect(settingsSchema.parse(input)).toMatchObject({
      pillPosition: 'center',
      hideIdlePill: false,
    })
  }

  for (const pillPosition of ['left', 'center', 'right', { x: -10, y: 20 }]) {
    expect(settingsSchema.parse({ pillPosition, hideIdlePill: true })).toMatchObject({
      pillPosition,
      hideIdlePill: true,
    })
  }

  for (const pillPosition of ['top', { x: 1, y: 2, extra: true }, { x: 1.5, y: 2 }]) {
    expect(settingsSchema.safeParse({ pillPosition }).success).toBe(false)
  }

  expect(settingsSchema.safeParse({ pillPosition: null, extra: true }).success).toBe(false)
})
