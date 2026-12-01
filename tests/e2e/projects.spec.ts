import { captureEvidence } from './evidence'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { navigate } from './p8-helpers'

test('project rules validate the shared template, preserve drafts and save edits and removals', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Settings')

    const card = page.getByLabel('Projects', { exact: true })

    await card.getByRole('button', { name: 'Add rule', exact: true }).click()
    await card.getByRole('button', { name: 'Save projects', exact: true }).click()
    await expect(card.getByRole('alert')).toHaveText('Rule 1: Enter a bundle ID')
    await card.getByLabel('Bundle ID', { exact: true }).fill('com.example.editor')
    await card.getByLabel('Window title pattern', { exact: true }).fill('missing capture')
    await card.getByRole('button', { name: 'Save projects', exact: true }).click()
    await expect(card.getByRole('alert')).toHaveText('Rule 1: Include {project} exactly once')
    await card.scrollIntoViewIfNeeded()
    await captureEvidence(page, 'p8-settings.png')
    await card.getByLabel('Window title pattern', { exact: true }).fill('* — {project} — Editor')
    await navigate(page, 'Cleanup')
    await navigate(page, 'Settings')

    await expect(card.getByLabel('Window title pattern', { exact: true })).toHaveValue(
      '* — {project} — Editor',
    )

    await card.getByRole('button', { name: 'Save projects', exact: true }).click()
    await expect(card.getByRole('status')).toHaveText('Saved')

    expect(
      JSON.parse(await readFile(join(userData, 'settings.json'), 'utf8')).projectRules,
    ).toEqual([{ bundleId: 'com.example.editor', pattern: '* — {project} — Editor' }])

    await page.reload()

    await expect(card.getByLabel('Window title pattern', { exact: true })).toHaveValue(
      '* — {project} — Editor',
    )

    await card.getByLabel('Window title pattern', { exact: true }).fill('{project} - Editor')
    await card.getByRole('button', { name: 'Save projects', exact: true }).click()
    await expect(card.getByRole('status')).toHaveText('Saved')
    await card.getByRole('button', { name: 'Remove project rule 1', exact: true }).click()
    await card.getByRole('button', { name: 'Save projects', exact: true }).click()
    await expect(card.getByRole('status')).toHaveText('Saved')

    expect(
      JSON.parse(await readFile(join(userData, 'settings.json'), 'utf8')).projectRules,
    ).toEqual([])
  } finally {
    await cleanup(app, userData)
  }
})
