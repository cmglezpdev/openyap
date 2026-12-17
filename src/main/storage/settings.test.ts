import { chmod, mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { Dictionary } from '@shared/dictionary/dictionary'
import { savedDictionary } from '@shared/dictionary/schema'
import { parseSettings, settingsSchema } from '@shared/settings'
import { keyRef } from '@shared/secrets/schema'
import { createSettingsStore } from './settings'

const defaults = settingsSchema.parse({})
const sharingOff = { enabled: false, installId: null, sentUsageId: null, pingedDay: null }

const optedOut = {
  ...defaults,
  cleanupPrompt: 'My tuned prompt',
  telemetry: {
    enabled: false,
    installId: crypto.randomUUID(),
    sentUsageId: null,
    pingedDay: '2026-12-15',
  },
}

const customSettings = settingsSchema.parse({
  pillPosition: 'right',
  hideIdlePill: true,
  models: {
    transcription: {
      provider: 'gateway',
      baseUrl: null,
      keyRef: crypto.randomUUID(),
      model: 'openai/whisper-1',
    },
    cleanup: {
      provider: 'gateway',
      baseUrl: null,
      keyRef: crypto.randomUUID(),
      model: 'openai/gpt-4.1-mini',
    },
  },
  cleanupPrompt: 'Keep my wording.',
  dictionary: [{ id: 'general', name: 'General', words: ['OpenYap', 'CMG'] }],
  hotkeys: {
    toggle: { kind: 'chord', keyCode: 0, modifiers: ['command'] },
    hold: { kind: 'modifier', keyCode: 60 },
    cancel: null,
  },
  recordingSound: 'chime',
  pauseMedia: false,
  theme: 'noise',
  sidebarOpen: false,
})

test.each([
  {
    name: 'a newer version with unknown nested and top-level keys',
    contents: JSON.stringify({
      ...customSettings,
      hotkeys: { ...customSettings.hotkeys, future: true },
      future: { enabled: true },
    }),
    expected: customSettings,
  },
  {
    name: 'one invalid recording sound',
    contents: JSON.stringify({ ...customSettings, recordingSound: 'nope' }),
    expected: { ...customSettings, recordingSound: defaults.recordingSound },
  },
  {
    name: 'an invalid required toggle shortcut',
    contents: JSON.stringify({
      ...customSettings,
      hotkeys: { ...customSettings.hotkeys, toggle: 'invalid' },
    }),
    expected: { ...customSettings, hotkeys: defaults.hotkeys },
  },
  {
    name: 'unparsable JSON',
    contents: '{broken json',
    expected: { ...defaults, telemetry: sharingOff },
  },
])('salvages $name and backs up the original only once', async ({ contents, expected }) => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-settings-'))

  try {
    await writeFile(join(directory, 'settings.json'), contents)

    const store = await createSettingsStore(directory)

    expect(store.get()).toEqual(expected)

    const files = (await readdir(directory)).sort()

    expect(files).toHaveLength(2)
    expect(files).toContain('settings.json')

    for (const backup of files.filter((name) => name !== 'settings.json')) {
      expect(backup).toMatch(/^settings\.invalid-\d+-[\da-f-]+\.json$/)
      expect(await readFile(join(directory, backup))).toEqual(Buffer.from(contents))
    }

    expect(JSON.parse(await readFile(join(directory, 'settings.json'), 'utf8'))).toEqual(expected)
    expect((await createSettingsStore(directory)).get()).toEqual(expected)
    expect((await readdir(directory)).sort()).toEqual(files)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('an unreadable settings file is moved aside untouched and loads with sharing off', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-settings-'))
  const contents = JSON.stringify(optedOut)

  try {
    await writeFile(join(directory, 'settings.json'), contents)
    await chmod(join(directory, 'settings.json'), 0o000)

    const store = await createSettingsStore(directory)

    expect(store.get()).toEqual({ ...defaults, telemetry: sharingOff })

    expect((await createSettingsStore(directory)).get()).toEqual({
      ...defaults,
      telemetry: sharingOff,
    })

    await store.update({ hideIdlePill: true })

    const backups = (await readdir(directory)).filter((name) => name !== 'settings.json')

    expect(backups).toHaveLength(1)
    expect(backups[0]).toMatch(/^settings\.invalid-\d+-[\da-f-]+\.json$/)
    await chmod(join(directory, backups[0] ?? ''), 0o600)
    expect(await readFile(join(directory, backups[0] ?? ''), 'utf8')).toBe(contents)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

const sharingOn = {
  ...optedOut,
  telemetry: { ...optedOut.telemetry, enabled: true, sentUsageId: 0 },
}

test.each(
  [optedOut, sharingOn].flatMap((saved) =>
    [
      { field: 'enabled', value: 'false' },
      { field: 'installId', value: 'not-a-uuid' },
      { field: 'sentUsageId', value: -1 },
      { field: 'pingedDay', value: 'yesterday' },
    ].map((change) => ({ ...change, saved, sharing: saved.telemetry.enabled })),
  ),
)(
  'an invalid telemetry $field with sharing $sharing turns sharing off',
  async ({ field, value, saved }) => {
    const directory = await mkdtemp(join(tmpdir(), 'openyap-settings-'))

    try {
      await writeFile(
        join(directory, 'settings.json'),
        JSON.stringify({ ...saved, telemetry: { ...saved.telemetry, [field]: value } }),
      )

      const { telemetry } = (await createSettingsStore(directory)).get()

      expect(telemetry.enabled).toBe(false)
      expect(telemetry.sentUsageId).toBeNull()
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  },
)

test('a settings link to a missing file is moved aside and loads with sharing off', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-settings-'))

  try {
    await symlink(join(directory, 'elsewhere.json'), join(directory, 'settings.json'))

    expect((await createSettingsStore(directory)).get()).toEqual({
      ...defaults,
      telemetry: sharingOff,
    })

    expect((await createSettingsStore(directory)).get().telemetry).toEqual(sharingOff)
    expect((await readdir(directory)).filter((name) => name !== 'settings.json')).toHaveLength(1)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('an unreadable settings file in a read-only folder starts with sharing off and is never replaced', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-settings-'))
  const contents = JSON.stringify(optedOut)

  try {
    await writeFile(join(directory, 'settings.json'), contents)
    await chmod(join(directory, 'settings.json'), 0o000)
    await chmod(directory, 0o500)

    const store = await createSettingsStore(directory)

    expect(store.get()).toEqual({ ...defaults, telemetry: sharingOff })
    await store.update({ hideIdlePill: true })
    expect(store.get().hideIdlePill).toBe(true)

    await chmod(directory, 0o700)
    await chmod(join(directory, 'settings.json'), 0o600)
    expect(await readdir(directory)).toEqual(['settings.json'])
    expect(await readFile(join(directory, 'settings.json'), 'utf8')).toBe(contents)
  } finally {
    await chmod(directory, 0o700)
    await rm(directory, { recursive: true, force: true })
  }
})

test('a recovery cut off after the move aside still loads with sharing off', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-settings-'))
  const recovered = { ...defaults, telemetry: sharingOff }

  try {
    await writeFile(
      join(directory, `settings.invalid-1-${crypto.randomUUID()}.json`),
      JSON.stringify(optedOut),
    )

    expect((await createSettingsStore(directory)).get()).toEqual(recovered)
    expect(JSON.parse(await readFile(join(directory, 'settings.json'), 'utf8'))).toEqual(recovered)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('missing settings use defaults without creating a file or backup', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-settings-'))

  try {
    expect((await createSettingsStore(directory)).get()).toEqual(defaults)
    expect(await readdir(directory)).toEqual([])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('existing settings with only pillPosition keep their position and receive new defaults', () => {
  expect(parseSettings('{"pillPosition":{"x":-900,"y":120}}')).toEqual({
    ...defaults,
    pillPosition: { x: -900, y: 120 },
  })
})

test.each(['', 'null', '{'])(
  'an unparsable settings file loads with sharing off: %s',
  (contents) => {
    expect(parseSettings(contents)).toEqual({ ...defaults, telemetry: sharingOff })
  },
)

test.each([
  '{"pillPosition":{"x":"3","y":4}}',
  '{"pillPosition":{"x":3}}',
  '{"pillPosition":{"x":1.5,"y":3}}',
  '{"pillPosition":null,"extra":true}',
])('invalid settings fall back to defaults: %s', (contents) => {
  expect(parseSettings(contents)).toEqual(defaults)
})

test('serialized position and model updates preserve every settings field and survive restart', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-settings-'))

  try {
    await writeFile(join(directory, 'settings.json'), '{"pillPosition":{"x":2,"y":3}}')

    const store = await createSettingsStore(directory)

    const config = {
      provider: 'gateway',
      baseUrl: null,
      keyRef: keyRef.parse(crypto.randomUUID()),
      model: 'model',
    } as const

    await Promise.all([
      store.update({
        models: { transcription: config, cleanup: null },
        dictionary: savedDictionary.parse([{ id: 'general', name: 'General', words: ['OpenYap'] }]),
      }),
      store.update({ pillPosition: { x: -50, y: 30 } }),
      store.update({ cleanupPrompt: 'Fix punctuation.' }),
    ])

    await store.flush()

    expect(JSON.parse(await readFile(join(directory, 'settings.json'), 'utf8'))).toEqual(
      store.get(),
    )

    expect((await createSettingsStore(directory)).get()).toEqual({
      ...defaults,
      pillPosition: { x: -50, y: 30 },
      models: { transcription: config, cleanup: null },
      dictionary: [{ id: 'general', name: 'General', words: ['OpenYap'] }],
      cleanupPrompt: 'Fix punctuation.',
    })

    store.get().dictionary[0]?.words.push('mutation')
    expect(Dictionary.of(store.get().dictionary).words).toEqual(['OpenYap'])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('settings subscribers see saved model changes immediately and can unsubscribe', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-settings-'))

  try {
    const store = await createSettingsStore(directory)
    const snapshots: boolean[] = []

    const unsubscribe = store.subscribe((settings) => {
      snapshots.push(settings.models.transcription !== null)
    })

    const config = {
      provider: 'gateway',
      baseUrl: null,
      keyRef: keyRef.parse(crypto.randomUUID()),
      model: 'model',
    } as const

    await store.update({ models: { transcription: config, cleanup: null } })
    await store.update({ models: { transcription: null, cleanup: null } })
    unsubscribe()
    await store.update({ models: { transcription: config, cleanup: null } })
    expect(snapshots).toEqual([true, false])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('a failed settings write leaves memory and subscribers unchanged and later writes recover', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-settings-'))

  try {
    const store = await createSettingsStore(directory)

    await store.update({
      dictionary: savedDictionary.parse([{ id: 'general', name: 'General', words: ['saved'] }]),
    })

    const seen: string[][] = []

    store.subscribe((value) => {
      seen.push(Dictionary.of(value.dictionary).words)
    })

    await rm(join(directory, 'settings.json'))
    await mkdir(join(directory, 'settings.json'))

    await expect(
      store.update({
        dictionary: savedDictionary.parse([{ id: 'general', name: 'General', words: ['lost'] }]),
      }),
    ).rejects.toThrow()

    expect(Dictionary.of(store.get().dictionary).words).toEqual(['saved'])
    expect(seen).toEqual([])
    await rm(join(directory, 'settings.json'), { recursive: true })

    await Promise.all([
      store.update((current) => ({
        dictionary: savedDictionary.parse(
          current.dictionary.map((section) => ({
            ...section,
            words: [...section.words, 'first'],
          })),
        ),
      })),
      store.update((current) => ({
        dictionary: savedDictionary.parse(
          current.dictionary.map((section) => ({
            ...section,
            words: [...section.words, 'second'],
          })),
        ),
      })),
    ])

    expect(Dictionary.of((await createSettingsStore(directory)).get().dictionary).words).toEqual([
      'saved',
      'first',
      'second',
    ])

    expect(seen).toEqual([
      ['saved', 'first'],
      ['saved', 'first', 'second'],
    ])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test.each([
  { bundleId: '', pattern: '{project}' },
  { bundleId: 'app', pattern: '*' },
  { bundleId: 'app', pattern: '{project} {project}' },
])('invalid project rules reject the settings file and fall back to defaults: %j', (rule) => {
  expect(parseSettings(JSON.stringify({ projectRules: [rule] }))).toEqual(defaults)
})

test('a hand-edited prompt or dictionary beyond the editor limits keeps every other setting', () => {
  const settings = {
    ...defaults,
    pauseMedia: false,
    cleanupPrompt: '',
    dictionary: [{ id: 'general', name: 'General', words: ['x'.repeat(200), ''] }],
  }

  expect(parseSettings(JSON.stringify(settings))).toEqual(settings)
})

test.each([{}, { pillPosition: null }, { pillPosition: { x: -900, y: 120 } }])(
  'legacy pill settings load without being quarantined: %j',
  async (legacy) => {
    const directory = await mkdtemp(join(tmpdir(), 'openyap-settings-'))

    try {
      await writeFile(
        join(directory, 'settings.json'),
        JSON.stringify({ ...legacy, dictionary: ['keep me'] }),
      )

      const store = await createSettingsStore(directory)

      expect(store.get()).toMatchObject({
        pillPosition: legacy.pillPosition ?? 'center',
        hideIdlePill: false,
        dictionary: [{ id: 'general', name: 'General', words: ['keep me'] }],
      })

      expect(await readdir(directory)).toEqual(['settings.json'])
      await store.update({ pillPosition: 'right', hideIdlePill: true })

      expect((await createSettingsStore(directory)).get()).toMatchObject({
        pillPosition: 'right',
        hideIdlePill: true,
        dictionary: [{ id: 'general', name: 'General', words: ['keep me'] }],
      })
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  },
)
