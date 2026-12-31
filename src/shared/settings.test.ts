import { expect, test } from 'vitest'
import { baseUrl } from './providers'
import { parseSettings, salvageSettings, settingsSchema } from './settings'
import { requests } from './app-ipc'

test('salvage reports unknown nested keys and resets only invalid leaves', () => {
  const defaults = settingsSchema.parse({})
  const hotkeys = { ...defaults.hotkeys, toggle: null, cancel: 'invalid', future: true }

  const recovered = salvageSettings({
    models: { transcription: { provider: 'future' }, cleanup: null, future: true },
    hotkeys,
    recordingSound: 'nope',
    dictionary: ['keep me'],
    future: true,
  })

  expect(recovered).toEqual({
    settings: {
      ...defaults,
      hotkeys: { ...defaults.hotkeys, toggle: null },
      dictionary: [{ id: 'general', name: 'General', words: ['keep me'] }],
    },
    dropped: [
      'models.transcription',
      'models.future',
      'hotkeys.cancel',
      'hotkeys.future',
      'recordingSound',
      'future',
    ],
  })
})

test('salvage reports a whole nested object when a required leaf cannot be recovered', () => {
  const defaults = settingsSchema.parse({})

  expect(
    salvageSettings({
      hotkeys: { ...defaults.hotkeys, toggle: 'invalid', hold: null },
      recordingSound: 'chime',
    }),
  ).toEqual({
    settings: { ...defaults, recordingSound: 'chime' },
    dropped: ['hotkeys.toggle', 'hotkeys'],
  })
})

test.each([null, [], 'settings', 42, false])('salvage resets a non-object file: %j', (value) => {
  expect(salvageSettings(value)).toEqual({
    settings: settingsSchema.parse({
      telemetry: { enabled: false, installId: null, sentUsageId: null, pingedDay: null },
    }),
    dropped: ['(file)'],
  })
})

test('salvage validates preprocessed positions as a whole and keeps valid siblings', () => {
  expect(salvageSettings({ pillPosition: { x: 3 }, hideIdlePill: true })).toEqual({
    settings: { ...settingsSchema.parse({}), hideIdlePill: true },
    dropped: ['pillPosition'],
  })

  expect(salvageSettings({ pillPosition: null }).dropped).toEqual([])
})

test('new and legacy settings default to Felt while saved sound choices survive parsing', () => {
  expect(settingsSchema.parse({}).recordingSound).toBe('felt')
  expect(parseSettings('{"pillPosition":{"x":5,"y":9}}').recordingSound).toBe('felt')
  expect(parseSettings('{"recordingSound":"tick"}').recordingSound).toBe('tick')
})

test('settings default to the system microphone and keep only a usable saved name', () => {
  expect(parseSettings('{"recordingSound":"tick"}').microphone).toBeNull()
  expect(parseSettings('{"microphone":"USB Mic"}').microphone).toBe('USB Mic')

  for (const microphone of ['', 42])
    expect(salvageSettings({ microphone })).toEqual({
      settings: settingsSchema.parse({}),
      dropped: ['microphone'],
    })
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

test('settings saved before the setup flag count as finished when they hold a speech model', () => {
  const model = {
    provider: 'gateway',
    baseUrl: null,
    keyRef: crypto.randomUUID(),
    model: 'whisper',
  }

  expect(parseSettings(JSON.stringify({ models: { transcription: model } })).setupDone).toBe(true)
  expect(parseSettings('{}').setupDone).toBe(false)
})

test('legacy settings gain the gradient theme and pinned sidebar without losing choices', () => {
  const legacy = parseSettings('{"dictionary":["OpenYap"],"recordingSound":"off"}')

  expect(legacy).toMatchObject({
    theme: 'gradient',
    sidebarOpen: true,
    dictionary: [{ id: 'general', name: 'General', words: ['OpenYap'] }],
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

test('legacy settings gain anonymous usage defaults without losing preferences', () => {
  expect(parseSettings('{"dictionary":["OpenYap"],"theme":"noise"}')).toMatchObject({
    dictionary: [{ id: 'general', name: 'General', words: ['OpenYap'] }],
    theme: 'noise',
    telemetry: { enabled: true, installId: null, sentUsageId: 0, pingedDay: null },
  })

  const telemetry = { enabled: false, installId: null, sentUsageId: null }

  expect(settingsSchema.parse({ telemetry }).telemetry).toEqual({ ...telemetry, pingedDay: null })

  for (const invalid of [
    { ...telemetry, extra: true },
    { ...telemetry, installId: 'not-a-uuid' },
    { ...telemetry, sentUsageId: -1 },
    { ...telemetry, sentUsageId: 1.5 },
    { ...telemetry, pingedDay: '2026-02-30' },
    { ...telemetry, pingedDay: '2026-12-03T12:00:00Z' },
  ])
    expect(settingsSchema.safeParse({ telemetry: invalid }).success).toBe(false)
})

test('dictionary migrates old words and salvages an old file without dropping anything', () => {
  const dictionary = [{ id: 'general', name: 'General', words: ['a', 'b'] }]

  expect(settingsSchema.parse({ dictionary: ['a', 'b'] }).dictionary).toEqual(dictionary)

  expect(salvageSettings({ dictionary: ['a', 'b'] })).toEqual({
    settings: { ...settingsSchema.parse({}), dictionary },
    dropped: [],
  })

  expect(settingsSchema.parse({}).dictionary).toEqual([
    { id: 'general', name: 'General', words: [] },
  ])

  const work = { id: 'work', name: 'Work', words: ['CMG'] }

  expect(settingsSchema.parse({ dictionary: [work] }).dictionary).toEqual([
    { id: 'general', name: 'General', words: [] },
    work,
  ])
})

test('notch settings parse and older settings get the corner layout', () => {
  expect(settingsSchema.parse({})).toMatchObject({ notchLayout: 'corner', pillPosition: 'center' })

  expect(settingsSchema.parse({ pillPosition: 'notch', notchLayout: 'wide' })).toMatchObject({
    pillPosition: 'notch',
    notchLayout: 'wide',
  })

  expect(settingsSchema.safeParse({ notchLayout: 'custom' }).success).toBe(false)
})
