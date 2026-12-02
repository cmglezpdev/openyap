import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { audioAudible, cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { navigate } from './p8-helpers'
import { configuredCapture } from './configured-capture'

test('project rules validate, preview titles, retain drafts, save per rule, and undo deletion', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  const stored = async () =>
    JSON.parse(await readFile(join(userData, 'settings.json'), 'utf8').catch(() => '{}'))
      .projectRules

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Settings')

    const section = page.getByRole('region', { name: 'Projects', exact: true })

    await section.getByRole('button', { name: 'Add rule', exact: true }).click()
    await section.getByLabel('Window title pattern', { exact: true }).fill('{project}')
    await section.getByLabel('Window title pattern', { exact: true }).blur()
    await expect(section.getByRole('alert')).toHaveText('Enter a bundle ID')
    await section.getByRole('button', { name: 'App: none', exact: true }).click()
    await page.getByRole('combobox', { name: 'App or bundle ID' }).fill('com.example.editor')
    await page.getByRole('option', { name: 'Use com.example.editor', exact: true }).click()

    const pattern = section.getByLabel('Window title pattern', { exact: true })

    await pattern.fill('missing capture')
    await pattern.blur()
    await expect(section.getByRole('alert')).toHaveText('Include {project} exactly once')
    await pattern.fill('* — {project} — Editor')

    await expect
      .poll(stored)
      .toEqual([{ bundleId: 'com.example.editor', pattern: '* — {project} — Editor' }])

    await section.getByLabel('Try a window title').fill('file.ts — OpenYap — Editor')

    await expect(section.getByRole('status').filter({ hasText: 'Project' })).toHaveText(
      'Project OpenYap',
    )

    await section.getByLabel('Try a window title').fill('unrelated title')
    await expect(section.getByRole('status').filter({ hasText: 'No match' })).toBeVisible()
    await pattern.fill('invalid draft')
    await navigate(page, 'Cleanup')
    await navigate(page, 'Settings')
    await expect(pattern).toHaveValue('invalid draft')

    expect(await stored()).toEqual([
      { bundleId: 'com.example.editor', pattern: '* — {project} — Editor' },
    ])

    await section.getByRole('button', { name: 'Done', exact: true }).click()
    await section.getByRole('button', { name: /^com\.example\.editor/ }).click()
    await expect(pattern).toHaveValue('* — {project} — Editor')
    await pattern.fill('{project} - Editor')

    await expect
      .poll(stored)
      .toEqual([{ bundleId: 'com.example.editor', pattern: '{project} - Editor' }])

    await page.reload()
    await section.getByRole('button', { name: /^com\.example\.editor/ }).click()
    await expect(pattern).toHaveValue('{project} - Editor')
    await section.getByRole('button', { name: 'Delete rule', exact: true }).click()
    await expect.poll(stored).toEqual([])
    await page.getByRole('button', { name: 'Undo', exact: true }).click()

    await expect
      .poll(stored)
      .toEqual([{ bundleId: 'com.example.editor', pattern: '{project} - Editor' }])
  } finally {
    await cleanup(app, userData)
  }
})

test('a failed project edit rolls back the rule and leaves its saved pattern intact', async () => {
  const userData = await temporaryUserData()

  await writeFile(
    join(userData, 'settings.json'),
    JSON.stringify({
      projectRules: [{ bundleId: 'com.example.editor', pattern: '{project} - Editor' }],
    }),
  )

  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Settings')

    const section = page.getByRole('region', { name: 'Projects', exact: true })

    await section.getByRole('button', { name: /^com\.example\.editor/ }).click()

    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('openyap:app:saveProjectRules')

      ipcMain.handle('openyap:app:saveProjectRules', () => ({
        ok: false,
        error: 'Project save failed',
      }))
    })

    const pattern = section.getByLabel('Window title pattern', { exact: true })

    await pattern.fill('* — {project} — Changed')
    await expect(page.getByText('Project save failed', { exact: true })).toBeVisible()
    await expect(pattern).toHaveValue('{project} - Editor')

    expect(
      JSON.parse(await readFile(join(userData, 'settings.json'), 'utf8')).projectRules,
    ).toEqual([{ bundleId: 'com.example.editor', pattern: '{project} - Editor' }])
  } finally {
    await cleanup(app, userData)
  }
})

test('project priority changes with the keyboard and dragging within one app', async () => {
  const userData = await temporaryUserData()
  const first = { bundleId: 'com.example.editor', pattern: '{project} - First' }
  const second = { bundleId: 'com.example.editor', pattern: '{project} - Second' }
  const other = { bundleId: 'com.example.other', pattern: '{project}' }

  await writeFile(
    join(userData, 'settings.json'),
    JSON.stringify({ projectRules: [first, other, second] }),
  )

  const app = await launch(userData)

  const stored = async () =>
    JSON.parse(await readFile(join(userData, 'settings.json'), 'utf8')).projectRules

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Settings')

    const section = page.getByRole('region', { name: 'Projects', exact: true })

    const firstGrip = section.getByRole('button', {
      name: 'Reorder rule 1. Use Up and Down arrows',
      exact: true,
    })

    await firstGrip.focus()
    await page.keyboard.press('ArrowDown')
    await expect.poll(stored).toEqual([second, other, first])
    await expect(section.getByRole('button', { name: 'Add rule', exact: true })).toBeEnabled()
    await page.keyboard.press('ArrowUp')
    await expect.poll(stored).toEqual([first, other, second])
    await expect(section.getByRole('button', { name: 'Add rule', exact: true })).toBeEnabled()
    await page.keyboard.press('ArrowDown')
    await expect.poll(stored).toEqual([second, other, first])
    await expect(section.getByRole('button', { name: 'Add rule', exact: true })).toBeEnabled()

    const nextGrip = section.getByRole('button', {
      name: 'Reorder rule 2. Use Up and Down arrows',
      exact: true,
    })

    await nextGrip.scrollIntoViewIfNeeded()

    const from = await firstGrip.boundingBox()
    const to = await nextGrip.boundingBox()

    if (!from || !to) throw new Error('Missing project grips')

    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 })
    await page.mouse.up()
    await expect.poll(stored).toEqual([first, other, second])
  } finally {
    await cleanup(app, userData)
  }
})

test('the project app picker suggests apps that received a dictation and returns focus on Escape', async () => {
  const userData = await temporaryUserData()
  const fixture = await configuredCapture(userData)
  const app = fixture.app

  try {
    const page = await windowByTitle(app, 'OpenYap')
    const pill = await windowByTitle(app, 'OpenYap Pill')

    await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
    await audioAudible(pill)
    await pill.getByRole('button', { name: 'Confirm recording' }).click()
    await expect(pill.locator('[data-session-id]')).toHaveCount(0)
    await navigate(page, 'Settings')

    const section = page.getByRole('region', { name: 'Projects', exact: true })

    await section.getByRole('button', { name: 'Add rule', exact: true }).click()

    const picker = section.getByRole('button', { name: 'App: none', exact: true })

    await picker.click()
    await expect(page.getByRole('option', { name: /Clipboard test/ })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(picker).toBeFocused()
    await picker.click()
    await page.getByRole('option', { name: /Clipboard test/ }).click()

    await expect(
      section.getByRole('button', { name: 'App: Clipboard test', exact: true }),
    ).toBeVisible()
  } finally {
    await fixture.close()
  }
})
