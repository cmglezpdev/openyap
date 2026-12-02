import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { providerServer } from '@main/providers/test-server'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import { configureCompatible, restoreClipboard, saveClipboard } from './provider-helpers'
import { dictate, navigate } from './p8-helpers'

const field = (page: Page) => page.getByRole('textbox', { name: 'Add or find a word' })
const chip = (page: Page, word: string) => page.getByRole('option', { name: word, exact: true })

const add = async (page: Page, text: string) => {
  await field(page).fill(text)
  await field(page).press('Enter')
}

const paste = async (page: Page, text: string) =>
  field(page).evaluate((input, text) => {
    const clipboardData = new DataTransfer()

    clipboardData.setData('text', text)

    input.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
    )
  }, text)

test('board adds, pastes, finds, edits, deletes and undoes, with persisted sort and keyboard focus', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Dictionary')
    await expect(page.getByText('Teach OpenYap your words')).toBeVisible()

    await expect(
      page.getByText('Words are fixed during cleanup. No cleanup model is selected.'),
    ).toBeVisible()

    await page.getByRole('button', { name: 'Choose model' }).click()
    await expect(page.getByRole('heading', { name: 'Cleanup', exact: true })).toBeVisible()
    await navigate(page, 'Dictionary')
    await add(page, ' OpenYap ')
    await expect(chip(page, 'OpenYap')).toBeVisible()
    await expect(field(page)).toHaveValue('')

    await paste(
      page,
      `openyap, Claude  Code; Zod\nGüines\tWord 2;Word 10;Alpha;Beta;Gamma;${'a'.repeat(101)}`,
    )

    await expect(
      page.getByRole('listbox', { name: 'Dictionary words' }).getByRole('option'),
    ).toHaveCount(9)

    await expect(page.getByText('Added 8 words, 1 already there, 1 too long')).toBeVisible()
    await field(page).fill('gui')
    await expect(page.getByRole('option').first()).toHaveAccessibleName('Güines')
    await field(page).press('Escape')
    await field(page).press('ArrowDown')
    await expect(chip(page, 'Gamma')).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(chip(page, 'Beta')).toBeFocused()
    await page.keyboard.press('Enter')
    await page.getByRole('textbox', { name: 'Edit Beta' }).fill('Renamed')
    await page.getByRole('textbox', { name: 'Edit Beta' }).press('Enter')
    await expect(chip(page, 'Renamed')).toBeVisible()
    await chip(page, 'Renamed').focus()
    await page.keyboard.press('Delete')
    await expect(chip(page, 'Renamed')).toHaveCount(0)
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    await expect(chip(page, 'Renamed')).toBeVisible()
    await chip(page, 'Zod').dblclick()
    await page.getByRole('textbox', { name: 'Edit Zod' }).fill('OPENYAP')
    await page.getByRole('textbox', { name: 'Edit Zod' }).press('Enter')
    await expect(page.getByRole('alert')).toHaveText('OpenYap is already here')
    await page.getByRole('textbox', { name: 'Edit Zod' }).press('Escape')
    // The paste toast covers the sort buttons, and Sonner keeps it while the window counts as hidden.
    await page.getByRole('button', { name: 'A to Z', exact: true }).press('Enter')
    await expect(page.getByRole('option').first()).toHaveAccessibleName('Alpha')

    await expect
      .poll(async () =>
        page.evaluate(async () => {
          const reply = await window.openyapApp.getSettings()

          return reply.ok ? reply.value.dictionary.includes('Renamed') : false
        }),
      )
      .toBe(true)

    await page.reload()

    await expect(page.getByRole('button', { name: 'A to Z', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    await expect(chip(page, 'Renamed')).toBeVisible()
    await field(page).fill('Not here')
    await expect(page.getByText('No words match “Not here”')).toBeVisible()
    await page.getByRole('button', { name: 'Add it', exact: true }).click()
    await expect(chip(page, 'Not here')).toBeVisible()
    await add(page, 'a'.repeat(101))
    await expect(page.getByRole('alert')).toHaveText('1 too long')
    await field(page).press('Escape')
    await page.reload()
    await expect(chip(page, 'Not here')).toBeVisible()

    const cut = 'W'.repeat(100)
    const whole = 'A phrase that fits in the board'
    const tooltip = page.locator('[data-slot="tooltip-content"]')

    await add(page, cut)
    await chip(page, cut).hover()
    await expect(tooltip).toHaveText(cut)
    await add(page, whole)
    await chip(page, whole).hover()
    await expect(tooltip).toHaveCount(0)
  } finally {
    await cleanup(app, userData)
  }
})

test('rapid saves rebase later changes after a failure and roll back a failed edit', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Dictionary')

    const settings = await page.evaluate(() => window.openyapApp.getSettings())

    if (!settings.ok) throw new Error(settings.error)

    await app.evaluate(({ ipcMain }, initial) => {
      let attempt = 0
      let stored = initial

      ipcMain.removeHandler('openyap:app:saveDictionary')

      ipcMain.handle('openyap:app:saveDictionary', async (_, input: { dictionary: string[] }) => {
        attempt++
        await new Promise((resolve) => setTimeout(resolve, 300))
        if (attempt === 1 || input.dictionary.includes('Unsaved'))
          return { ok: false, error: 'Settings disk is read-only' }

        stored = { ...stored, dictionary: input.dictionary }

        return { ok: true, value: stored }
      })

      ipcMain.removeHandler('openyap:app:getSettings')
      ipcMain.handle('openyap:app:getSettings', () => ({ ok: true, value: stored }))
    }, settings.value)

    await add(page, 'Fails')
    await add(page, 'Survives')
    await add(page, 'Also survives')
    await expect(chip(page, 'Also survives')).toBeVisible()
    await expect(page.getByText('Settings disk is read-only', { exact: true })).toBeVisible()
    await expect(chip(page, 'Fails')).toHaveCount(0)

    await expect
      .poll(() =>
        page.evaluate(async () => {
          const reply = await window.openyapApp.getSettings()

          return reply.ok ? reply.value.dictionary : []
        }),
      )
      .toEqual(['Survives', 'Also survives'])

    await add(page, 'Unsaved')
    await expect(chip(page, 'Unsaved')).toBeVisible()
    await expect(chip(page, 'Unsaved')).toHaveCount(0)
    await page.reload()
    await expect(page.getByRole('option')).toHaveCount(2)
  } finally {
    await cleanup(app, userData)
  }
})

test('saved dictionary words reach the cleanup provider', async () => {
  const userData = await temporaryUserData()
  const server = await providerServer('openai-compatible')
  const app = await launch(userData)
  const clipboard = await saveClipboard(app)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await configureCompatible(page, server.url, 'dictionary-fixture-1234')
    await navigate(page, 'Dictionary')
    await add(page, 'OpenYap')
    await expect(chip(page, 'OpenYap')).toBeVisible()

    await expect
      .poll(() =>
        page.evaluate(async () => {
          const reply = await window.openyapApp.getSettings()

          return reply.ok ? reply.value.dictionary : []
        }),
      )
      .toEqual(['OpenYap'])

    await dictate(await windowByTitle(app, 'OpenYap Pill'))

    await expect
      .poll(
        () =>
          server.requests.filter((request) => request.path.endsWith('/chat/completions')).length,
      )
      .toBe(1)

    expect(
      server.requests.find((request) => request.path.endsWith('/chat/completions'))?.body,
    ).toContain('OpenYap')
  } finally {
    await restoreClipboard(app, clipboard)
    await cleanup(app, userData)
    await server.close()
  }
})

test('1000 words stay inside the board, enforce the limit, and support keyboard sorting and undo', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await navigate(page, 'Dictionary')
    await paste(page, Array.from({ length: 1002 }, (_, index) => `Word ${index + 1}`).join('\n'))
    await expect(page.getByRole('option')).toHaveCount(1000)
    await expect(page.getByText('Added 1000 words, 2 over the limit of 1000')).toBeVisible()
    await add(page, 'Overflow')
    await expect(page.getByRole('alert')).toHaveText('1 over the limit of 1000')
    await field(page).press('Escape')
    await page.getByRole('button', { name: 'A to Z', exact: true }).click()
    await field(page).press('ArrowDown')
    await expect(chip(page, 'Word 1')).toBeFocused()
    await page.keyboard.press('End')
    await expect(chip(page, 'Word 1000')).toBeFocused()
    await page.keyboard.press('Delete')
    await expect(page.getByRole('option')).toHaveCount(999)
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    await expect(page.getByRole('option')).toHaveCount(1000)

    for (const [width, height] of [
      [860, 620],
      [1440, 900],
    ]) {
      await app.evaluate(
        ({ BrowserWindow }, size) => {
          const main = BrowserWindow.getAllWindows().find(
            (window) => window.getTitle() === 'OpenYap',
          )

          if (main && size[0] && size[1]) main.setContentSize(size[0], size[1])
        },
        [width, height],
      )

      await expect
        .poll(() =>
          page.getByTestId('dictionary-board').evaluate((board) => {
            const scroller = board.closest('.shell-page')

            return (
              !!scroller &&
              scroller.scrollHeight === scroller.clientHeight &&
              board.scrollHeight > board.clientHeight
            )
          }),
        )
        .toBe(true)
    }

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.getByRole('button', { name: 'Newest', exact: true }).click()
    await expect(page.getByRole('option').first()).toHaveAccessibleName('Word 1000')
  } finally {
    await cleanup(app, userData)
  }
})

test('the chip menu edits, copies and deletes a word or the selection', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)
  const saved = await saveClipboard(app)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    const item = (name: RegExp) => page.getByRole('menuitem', { name })

    await navigate(page, 'Dictionary')
    await paste(page, 'Zod, Vercel, Linear')
    await chip(page, 'Zod').click({ button: 'right' })
    await item(/^Copy/).click()
    await expect(page.getByText('Copied Zod')).toBeVisible()
    expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe('Zod')

    await chip(page, 'Zod').click({ button: 'right' })
    await item(/^Edit/).click()
    await page.getByRole('textbox', { name: 'Edit Zod' }).fill('Zod 4')
    await page.keyboard.press('Enter')
    await expect(chip(page, 'Zod 4')).toBeFocused()

    await chip(page, 'Zod 4').dblclick()

    const editor = page.getByRole('textbox', { name: 'Edit Zod 4' })

    await editor.fill('Zod 5')
    await editor.dblclick()
    await expect(editor).toHaveValue('Zod 5')
    await field(page).click()
    await page.keyboard.type('Electron')
    await expect(field(page)).toHaveValue('Electron')
    await field(page).fill('')
    await expect(chip(page, 'Zod 5')).toBeVisible()

    await chip(page, 'Vercel').click({ modifiers: ['Meta'] })
    await chip(page, 'Linear').click({ modifiers: ['Meta'] })
    await chip(page, 'Linear').click({ button: 'right' })
    await item(/^Delete 2 words/).click()
    await expect(page.getByRole('option')).toHaveCount(1)
  } finally {
    await restoreClipboard(app, saved)
    await cleanup(app, userData)
  }
})
