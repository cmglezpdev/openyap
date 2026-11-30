import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { recordingSound } from '@shared/sounds'
import { configuredCapture } from './configured-capture'
import { audioAudible, cleanup, launch, temporaryUserData, windowByTitle } from './helpers'

test('recording sounds preview in order, save on change, and survive a reload', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    expect(new URL(page.url()).protocol).toBe('file:')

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

for (const sound of recordingSound.options) {
  test(`built file pages play recording cues for ${sound}`, async () => {
    const userData = await temporaryUserData()
    const fixture = await configuredCapture(userData)
    const app = fixture.app

    try {
      const page = await windowByTitle(app, 'OpenYap')
      const pill = await windowByTitle(app, 'OpenYap Pill')

      expect(new URL(pill.url()).protocol).toBe('file:')

      const select = page.getByRole('combobox', { name: 'Recording sound' })

      await select.selectOption(sound)
      await expect(select).toBeEnabled()
      await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
      await audioAudible(pill)
      if (sound !== 'off')
        await expect
          .poll(() =>
            pill.evaluate(
              (name) => performance.getEntriesByName(name).length,
              `openyap:sound:start:${sound}`,
            ),
          )
          .toBe(1)

      await pill.getByRole('button', { name: 'Confirm recording' }).click()
      await expect(pill.locator('[data-state="recording"]')).toHaveCount(0)
      if (sound !== 'off')
        await expect
          .poll(() =>
            pill.evaluate(
              (name) => performance.getEntriesByName(name).length,
              `openyap:sound:stop:${sound}`,
            ),
          )
          .toBe(1)

      const marks = await pill.evaluate(() =>
        performance
          .getEntriesByType('mark')
          .filter((entry) => entry.name.startsWith('openyap:sound:'))
          .map((entry) => entry.name),
      )

      expect(marks).toEqual(
        sound === 'off' ? [] : [`openyap:sound:start:${sound}`, `openyap:sound:stop:${sound}`],
      )
    } finally {
      await fixture.close()
    }
  })
}
