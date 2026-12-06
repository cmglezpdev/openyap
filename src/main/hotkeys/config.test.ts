import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { defaultHotkeys } from '@shared/hotkeys'
import { createHotkeyConfig } from './config'
import { createSettingsStore } from '@main/storage/settings'

const directories: string[] = []

afterEach(async () => {
  for (const directory of directories.splice(0))
    await rm(directory, { recursive: true, force: true })
})

async function setup() {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-hotkeys-'))

  directories.push(directory)

  const settings = await createSettingsStore(directory)
  const platform = { setHotkeys: vi.fn() }

  return { settings, platform, config: createHotkeyConfig({ settings, platform }) }
}

const idleHotkeys = { ...defaultHotkeys, cancel: null }

const modifierOnly = {
  ...defaultHotkeys,
  pasteLast: null,
  cancel: null,
  toggle: null,
  hold: { kind: 'modifier', keyCode: 54 },
} as const

test('the helper gets the saved hotkeys at start and each time they change, and nothing for unrelated settings', async () => {
  const h = await setup()

  expect(h.platform.setHotkeys.mock.calls).toEqual([[idleHotkeys]])
  await h.settings.update({ pillPosition: { x: 1, y: 2 } })
  expect(h.platform.setHotkeys).toHaveBeenCalledTimes(1)
  await h.settings.update({ hotkeys: modifierOnly })
  expect(h.platform.setHotkeys).toHaveBeenLastCalledWith(modifierOnly)
})

test('suspending sends null while the recorder listens, and resuming sends the saved hotkeys', async () => {
  const h = await setup()

  h.config.suspend(true)
  expect(h.platform.setHotkeys).toHaveBeenLastCalledWith(null)
  await h.settings.update({ hotkeys: modifierOnly })
  expect(h.platform.setHotkeys).toHaveBeenCalledTimes(2)
  h.config.suspend(true)
  h.config.suspend(false)

  expect(h.platform.setHotkeys.mock.calls.map((call) => call[0])).toEqual([
    idleHotkeys,
    null,
    modifierOnly,
  ])
})

test('Cancel is armed only while recording and stays suspended while the shortcut recorder listens', async () => {
  const h = await setup()

  h.config.setRecording(true)
  expect(h.platform.setHotkeys).toHaveBeenLastCalledWith(defaultHotkeys)
  h.config.setRecording(true)
  expect(h.platform.setHotkeys).toHaveBeenCalledTimes(2)
  h.config.suspend(true)
  h.config.setRecording(false)
  h.config.setRecording(true)
  expect(h.platform.setHotkeys).toHaveBeenCalledTimes(3)
  h.config.suspend(false)
  expect(h.platform.setHotkeys).toHaveBeenLastCalledWith(defaultHotkeys)

  await h.settings.update({
    hotkeys: { ...defaultHotkeys, cancel: { kind: 'chord', keyCode: 53, modifiers: ['option'] } },
  })

  expect(h.platform.setHotkeys).toHaveBeenLastCalledWith(h.settings.get().hotkeys)
  h.config.setRecording(false)
  expect(h.platform.setHotkeys).toHaveBeenLastCalledWith(idleHotkeys)
})

test('Paste last remains armed while idle and recording, and is suspended with every other hotkey', async () => {
  const h = await setup()

  expect(h.platform.setHotkeys).toHaveBeenLastCalledWith(
    expect.objectContaining({ pasteLast: defaultHotkeys.pasteLast }),
  )

  h.config.setRecording(true)

  expect(h.platform.setHotkeys).toHaveBeenLastCalledWith(
    expect.objectContaining({ pasteLast: defaultHotkeys.pasteLast }),
  )

  h.config.suspend(true)
  expect(h.platform.setHotkeys).toHaveBeenLastCalledWith(null)
  h.config.setRecording(false)
  h.config.suspend(false)

  expect(h.platform.setHotkeys).toHaveBeenLastCalledWith(
    expect.objectContaining({ pasteLast: defaultHotkeys.pasteLast }),
  )
})
