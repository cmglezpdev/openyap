import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { navigate } from './p8-helpers'
import { recordingSound, recordingSoundLabels } from '@shared/sounds'
import { configuredCapture } from './configured-capture'
import { audioAudible, cleanup, launch, temporaryUserData, windowByTitle } from './helpers'

test('recording sounds preview in order, save on change, and survive a reload', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    expect(new URL(page.url()).protocol).toBe('file:')

    await navigate(page, 'Settings')

    const card = page.getByRole('region', { name: 'Sound', exact: true })
    const group = card.getByRole('radiogroup', { name: 'Recording sound' })

    await expect(group.getByRole('radio', { name: 'Felt', exact: true })).toBeChecked()
    await expect(group.getByRole('radio')).toHaveCount(7)
    await group.getByRole('radio', { name: 'Tick', exact: true }).click()
    await expect(card.getByRole('button', { name: 'Play Tick', exact: true })).toBeVisible()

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
    await expect(group.getByRole('radio', { name: 'Tick', exact: true })).toBeChecked()

    expect(JSON.parse(await readFile(join(userData, 'settings.json'), 'utf8')).recordingSound).toBe(
      'tick',
    )

    await group.getByRole('radio', { name: 'Off', exact: true }).click()
    await expect(group.getByRole('radio', { name: 'Off', exact: true })).toBeChecked()
    await expect(card.getByRole('button', { name: 'Play Off' })).toHaveCount(0)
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

    const group = page.getByRole('radiogroup', { name: 'Recording sound' })

    for (const sound of recordingSound.options) {
      await group.getByRole('radio', { name: recordingSoundLabels[sound], exact: true }).click()

      await expect(
        group.getByRole('radio', { name: recordingSoundLabels[sound], exact: true }),
      ).toBeChecked()

      if (sound !== 'off')
        await expect(
          page.getByRole('button', { name: `Play ${recordingSoundLabels[sound]}`, exact: true }),
        ).toBeVisible()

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
