import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { navigate } from './p8-helpers'
import { recordingSound } from '@shared/sounds'
import { configuredCapture } from './configured-capture'
import { audioAudible, cleanup, launch, temporaryUserData, windowByTitle } from './helpers'

test('recording sounds preview in order, save on change, and survive a reload', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    expect(new URL(page.url()).protocol).toBe('file:')

    await navigate(page, 'Settings')

    const card = page.locator('[data-slot="card"][aria-label="Recording sound"]')
    const select = card.getByRole('combobox', { name: 'Recording sound' })

    await expect(select).toHaveValue('felt')

    await expect(select.locator('option')).toHaveText([
      'Felt',
      'Felt duo',
      'Thock',
      'Pop',
      'Tick',
      'Chime',
      'Off',
    ])

    await select.selectOption('tick')
    await expect(select).toBeEnabled()
    await card.getByRole('button', { name: 'Play', exact: true }).click()
    await expect(card.getByRole('button', { name: 'Play', exact: true })).toBeEnabled()

    const marks = await page.evaluate(() =>
      performance
        .getEntriesByType('mark')
        .filter((entry) => entry.name.startsWith('openyap:sound:'))
        .map((entry) => ({ name: entry.name, at: entry.startTime })),
    )

    expect(marks.map((entry) => entry.name)).toEqual([
      'openyap:sound:start:tick',
      'openyap:sound:stop:tick',
    ])

    expect((marks[1]?.at ?? 0) - (marks[0]?.at ?? 0)).toBeGreaterThanOrEqual(170)
    await page.reload()
    await expect(select).toHaveValue('tick')

    expect(JSON.parse(await readFile(join(userData, 'settings.json'), 'utf8')).recordingSound).toBe(
      'tick',
    )

    await select.selectOption('off')
    await expect(card.getByRole('button', { name: 'Play', exact: true })).toBeDisabled()
  } finally {
    await cleanup(app, userData)
  }
})

test('built file pages play recording cues for every sound', async () => {
  const userData = await temporaryUserData()
  const fixture = await configuredCapture(userData)
  const app = fixture.app

  try {
    const page = await windowByTitle(app, 'OpenYap')
    const pill = await windowByTitle(app, 'OpenYap Pill')

    expect(new URL(pill.url()).protocol).toBe('file:')

    await navigate(page, 'Settings')

    const select = page.getByRole('combobox', { name: 'Recording sound' })

    for (const sound of recordingSound.options) {
      await select.selectOption(sound)
      await expect(select).toBeEnabled()
      await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
      await audioAudible(pill)
      await pill.getByRole('button', { name: 'Confirm recording' }).click()
      await expect(pill.locator('[data-session-id]')).toHaveCount(0)

      await expect
        .poll(() =>
          pill.evaluate(() =>
            performance
              .getEntriesByType('mark')
              .filter((entry) => entry.name.startsWith('openyap:sound:'))
              .map((entry) => entry.name),
          ),
        )
        .toEqual(
          sound === 'off' ? [] : [`openyap:sound:start:${sound}`, `openyap:sound:stop:${sound}`],
        )

      await pill.evaluate(() => {
        for (const entry of performance.getEntriesByType('mark'))
          if (entry.name.startsWith('openyap:')) performance.clearMarks(entry.name)
      })
    }
  } finally {
    await fixture.close()
  }
})
