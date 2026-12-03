import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { providerServer } from '@main/providers/test-server'
import { cleanup, launch, temporaryUserData, windowByTitle } from './helpers'
import {
  configureCompatible,
  openOnboardingStep,
  keyMatches,
  restoreClipboard,
  saveClipboard,
} from './provider-helpers'
import { navigate } from './p8-helpers'

const shown = (page: Page) => page.locator('.shell-page:not([hidden])')
const hero = (page: Page) => shown(page).getByRole('region', { name: 'In use' })

async function openPromptTest(page: Page) {
  await navigate(page, 'Cleanup')
  await page.getByRole('tab', { name: 'Prompt and test', exact: true }).click()
}

const undo = (page: Page, message: string) =>
  page
    .locator('[data-sonner-toast]', { hasText: message })
    .getByRole('button', { name: 'Undo' })
    .click()

const models = (page: Page) =>
  page.evaluate(async () => {
    const reply = await window.openyapApp.getSettings()

    if (!reply.ok) throw new Error(reply.error)

    const { transcription, cleanup } = reply.value.models

    return [transcription?.model ?? null, cleanup?.model ?? null]
  })

const storedKeys = (page: Page) =>
  page.evaluate(async () => {
    const reply = await window.openyapApp.getSettings()

    if (!reply.ok) throw new Error(reply.error)

    return reply.value.keys
  })

test('a first run adds a named key, chooses both models, deletes the key with undo and keeps all after a restart', async () => {
  const userData = await temporaryUserData()
  const server = await providerServer('openai-compatible')
  let app = await launch(userData)

  try {
    let page = await windowByTitle(app, 'OpenYap')

    await openOnboardingStep(page, 'API key Required')

    const form = page

    await form.getByRole('button', { name: 'OpenAI-compatible' }).click()
    await form.getByRole('button', { name: 'Add key', exact: true }).click()
    await expect(form.getByRole('alert')).toHaveCount(3)
    await expect(form.getByLabel('Name', { exact: true })).toBeFocused()
    await form.getByLabel('Name', { exact: true }).fill('Groq')
    await form.getByLabel('API key', { exact: true }).fill('models-fixture-key-4321')
    await form.getByLabel('Base URL', { exact: true }).fill('localhost:11434/v1')
    await form.getByRole('button', { name: 'Add key', exact: true }).click()
    await expect(form.getByRole('alert')).toContainText('Enter a full URL')
    await form.getByLabel('Base URL', { exact: true }).fill(server.url)
    await form.getByLabel('Base URL', { exact: true }).press('Enter')

    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await expect(hero(page).getByRole('button', { name: /^Key: Groq/ })).toBeVisible()
    await expect(hero(page)).toContainText('Choose one below to dictate.')
    await expect(shown(page).getByText('Looks like speech to text')).toBeVisible()
    await expect(shown(page).getByText('No prices from this server')).toBeVisible()

    const search = shown(page).getByRole('textbox', { name: 'Search models' })

    await search.fill('whisper')
    await expect(shown(page).getByRole('radio')).toHaveCount(1)
    await search.press('ArrowDown')
    await expect(shown(page).getByRole('radio')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(hero(page)).toContainText('whisper-1')
    await expect(shown(page).getByRole('radio', { name: /^whisper-1/ })).toBeChecked()
    expect(await models(page)).toEqual(['whisper-1', null])

    // A toast over the setup footer would take the clicks meant for Continue and Skip.
    const chosen = page.locator('[data-sonner-toast]', { hasText: 'Speech to text uses whisper-1' })

    const footer = page
      .locator('footer')
      .filter({ has: page.getByRole('button', { name: 'Back', exact: true }) })

    await expect
      .poll(async () => {
        const [toast, bar] = await Promise.all([chosen.boundingBox(), footer.boundingBox()])

        return toast && bar ? toast.y + toast.height <= bar.y : false
      })
      .toBe(true)

    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await page.getByRole('button', { name: 'Skip for now', exact: true }).click()
    await navigate(page, 'Cleanup')

    await expect(hero(page)).toContainText(
      'OpenYap pastes the raw transcript until you choose one.',
    )

    await expect(hero(page).getByRole('button', { name: /^Key: Groq/ })).toBeVisible()

    await shown(page)
      .getByRole('radio', { name: /^Cleanup, / })
      .click()

    await expect(hero(page)).toContainText('cleanup-model')
    expect(await models(page)).toEqual(['whisper-1', 'cleanup-model'])

    // A model that the server does not list.
    await shown(page).getByRole('textbox', { name: 'Search models' }).fill('cleanup-x')
    await shown(page).getByRole('button', { name: 'Use “cleanup-x” as the id' }).click()
    await expect.poll(() => models(page)).toEqual(['whisper-1', 'cleanup-x'])
    await undo(page, 'Cleanup uses cleanup-x')
    await expect.poll(() => models(page)).toEqual(['whisper-1', 'cleanup-model'])
    await hero(page).getByRole('button', { name: 'Turn off cleanup' }).click()
    await expect.poll(() => models(page)).toEqual(['whisper-1', null])
    await undo(page, 'Cleanup is off')
    await expect.poll(() => models(page)).toEqual(['whisper-1', 'cleanup-model'])

    // One request checks the key when it is added, and one lists the models for both pages.
    expect(
      server.requests
        .filter(({ path }) => path === '/models')
        .map(({ headers }) => headers.authorization),
    ).toEqual(['Bearer models-fixture-key-4321', 'Bearer models-fixture-key-4321'])

    await navigate(page, 'API keys')

    const keys = shown(page).locator('[data-slot="item"]')

    await expect(keys).toHaveCount(1)
    await expect(keys).toContainText('••••4321')
    await expect(keys.getByRole('link', { name: 'Open Speech to text' })).toBeVisible()
    await expect(keys.getByRole('link', { name: 'Open Cleanup' })).toBeVisible()

    await page.getByRole('button', { name: 'Actions for Groq' }).click()
    await page.getByRole('menuitem', { name: 'Rename' }).click()
    await expect(page.getByLabel('Key name')).toBeFocused()
    await page.getByLabel('Key name').fill('Groq speed')
    await page.keyboard.press('Enter')
    await expect(keys).toContainText('Groq speed')

    await page.getByRole('button', { name: 'Actions for Groq speed' }).click()
    await page.getByRole('menuitem', { name: 'Replace key…' }).click()
    await page.getByLabel('New key', { exact: true }).fill('models-fixture-key-8765')
    await page.getByRole('button', { name: 'Replace', exact: true }).click()
    await expect(keys).toContainText('••••8765')

    await page.getByRole('button', { name: 'Actions for Groq speed' }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()

    await expect(page.getByRole('alertdialog')).toContainText(
      'Speech to text and Cleanup use this key',
    )

    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(page.getByText('No API keys yet')).toBeVisible()
    expect(await models(page)).toEqual([null, null])

    await undo(page, 'Groq speed deleted')

    await expect(keys).toContainText('••••8765')
    expect(await models(page)).toEqual(['whisper-1', 'cleanup-model'])

    await app.close()
    expect(await keyMatches(userData, 'models-fixture-key-8765')).toEqual([])
    app = await launch(userData)
    page = await windowByTitle(app, 'OpenYap')
    await navigate(page, 'Cleanup')
    await expect(hero(page)).toContainText('cleanup-model')
    await expect(hero(page).getByRole('button', { name: /^Key: Groq speed/ })).toBeVisible()
    await expect(shown(page).getByRole('radio', { name: /^Cleanup, / })).toBeChecked()

    expect(server.requests.at(-1)?.headers.authorization).toBe('Bearer models-fixture-key-8765')
  } finally {
    await cleanup(app, userData)
    await server.close()
  }
})

test('a key in use can be deleted for another key of the same server, and a duplicate name is refused', async () => {
  const userData = await temporaryUserData()
  const server = await providerServer('openai-compatible')
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await configureCompatible(page, server.url, 'first-fixture-key-1111')
    await navigate(page, 'API keys')
    await page.getByRole('button', { name: 'Add key', exact: true }).click()

    const form = page.getByRole('region', { name: 'New key' })

    await form.getByRole('button', { name: 'OpenAI-compatible' }).click()
    await form.getByLabel('Name', { exact: true }).fill('e2e KEY')
    await form.getByLabel('API key', { exact: true }).fill('second-fixture-key-2222')
    await form.getByLabel('Base URL', { exact: true }).fill(server.url)
    await form.getByRole('button', { name: 'Add key', exact: true }).click()
    await expect(form.getByRole('alert')).toHaveText('Another key has this name')
    await form.getByLabel('Name', { exact: true }).fill('Second')
    await form.getByRole('button', { name: 'Add key', exact: true }).click()
    await expect(form).toHaveCount(0)

    await page.getByRole('button', { name: 'Actions for E2E key' }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()

    await expect(
      page.getByRole('alertdialog').getByRole('combobox', { name: 'Use instead: Second' }),
    ).toBeVisible()

    await page.getByRole('button', { name: 'Switch and delete' }).click()
    await expect(shown(page).locator('[data-slot="item"]')).toHaveCount(1)
    expect(await models(page)).toEqual(['whisper-1', 'cleanup-model'])
    await navigate(page, 'Speech to text')
    await expect(hero(page).getByRole('button', { name: /^Key: Second/ })).toBeVisible()
  } finally {
    await cleanup(app, userData)
    await server.close()
  }
})

test('a prompt test runs the unsaved prompt, shows the changes, and compares and repeats runs', async () => {
  const userData = await temporaryUserData()

  const server = await providerServer('openai-compatible', {
    finalText: 'The pill is stuck on macOS.',
  })

  const app = await launch(userData)
  const clipboard = await saveClipboard(app)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await configureCompatible(page, server.url, 'bench-fixture-key-1234')
    await openPromptTest(page)

    const text = page.getByLabel('Text to clean', { exact: true })
    const result = page.getByRole('region', { name: 'Result' })

    await page.getByRole('button', { name: 'Commit message' }).click()
    await expect(text).toHaveValue(/^fix the key binding/)
    await text.fill('so the pill is stuck on macos')
    await page.getByLabel('Cleanup prompt', { exact: true }).fill('Unsaved prompt for the bench.')
    await expect(page.getByText('draft prompt')).toBeVisible()
    await text.press('Meta+Enter')
    await expect(result.locator('del')).toHaveText('so')
    await expect(result).toContainText('10 in · 3 out')
    await expect(result).toContainText('no price')

    const bodies = () =>
      server.requests
        .filter(({ path }) => path.endsWith('/chat/completions'))
        .map(({ body }) => body)

    expect(bodies()).toHaveLength(1)
    expect(bodies()[0]).toContain('Unsaved prompt for the bench.')
    expect(bodies()[0]).toContain('so the pill is stuck on macos')

    await result.getByRole('button', { name: 'Copy the result' }).click()

    await expect
      .poll(() => app.evaluate(({ clipboard }) => clipboard.readText()))
      .toBe('The pill is stuck on macOS.')

    await page.getByRole('button', { name: 'Discard' }).click()
    await expect(result).toContainText('The prompt changed after this run')
    await result.getByRole('button', { name: 'Run again' }).click()

    const runs = page.getByRole('radiogroup', { name: 'Last runs' })

    await expect(runs.getByRole('radio')).toHaveCount(2)

    await expect(
      runs.getByRole('radio', { name: /^Run 2, Default prompt|^Run 2, Saved/ }),
    ).toBeChecked()

    await runs.getByRole('radio', { name: /^Run 2/ }).focus()
    await page.keyboard.press('ArrowDown')
    await expect(runs.getByRole('radio', { name: /^Run 1, Draft 1/ })).toBeChecked()
    await runs.getByRole('button', { name: 'Use prompt' }).click()

    await expect(page.getByLabel('Cleanup prompt', { exact: true })).toHaveValue(
      'Unsaved prompt for the bench.',
    )

    // Nothing of a test is saved or counted.
    expect(
      await page.evaluate(async () => {
        const usage = await window.openyapApp.listUsage()

        return usage.ok ? usage.value.length : -1
      }),
    ).toBe(0)
  } finally {
    await restoreClipboard(app, clipboard)
    await cleanup(app, userData)
    await server.close()
  }
})

test('a failed test shows the provider error and no price', async () => {
  const userData = await temporaryUserData()

  const server = await providerServer('openai-compatible', { cleanupError: 'model is overloaded' })
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await configureCompatible(page, server.url, 'bench-fixture-key-1234')
    await openPromptTest(page)
    await page.getByRole('button', { name: 'Run', exact: true }).click()

    const result = page.getByRole('region', { name: 'Result' })

    await expect(result).toContainText('Failed')
    await expect(result.getByRole('button', { name: 'Try again' })).toBeEnabled()
  } finally {
    await cleanup(app, userData)
    await server.close()
  }
})

test('a dictation into the test box fills it, can be cancelled, and stops when the page is left', async () => {
  const userData = await temporaryUserData()

  const server = await providerServer('openai-compatible', {
    rawText: 'dictated into the test box',
  })

  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await configureCompatible(page, server.url, 'dictate-fixture-key-1234')
    await openPromptTest(page)

    await page.evaluate(() => {
      const media = navigator.mediaDevices
      const ask = media.getUserMedia.bind(media)
      const tracks: MediaStreamTrack[] = []

      media.getUserMedia = async (constraints) => {
        const stream = await ask(constraints)

        tracks.push(...stream.getTracks())

        return stream
      }

      Object.assign(window, {
        live: () => tracks.filter((track) => track.readyState === 'live').length,
      })
    })

    const live = () => page.evaluate(() => (Reflect.get(window, 'live') as () => number)())
    const text = page.getByLabel('Text to clean', { exact: true })
    const before = await text.inputValue()
    const dictate = page.getByRole('button', { name: 'Dictate', exact: true })
    const stop = page.getByRole('button', { name: /Stop$/ })

    await dictate.click()
    await expect(stop).toContainText('0:01')
    expect(await live()).toBe(1)
    await page.keyboard.press('Escape')
    await expect(dictate).toBeVisible()
    expect(await live()).toBe(0)
    await dictate.click()
    await expect(stop).toBeVisible()
    await page.getByRole('button', { name: 'Cancel the recording' }).click()
    await expect(dictate).toBeVisible()

    await dictate.click()
    await expect(stop).toBeVisible()
    await navigate(page, 'History')
    expect(await live()).toBe(0)
    await navigate(page, 'Cleanup')
    await expect(dictate).toBeVisible()
    await expect(text).toHaveValue(before)
    expect(server.requests.some(({ path }) => path === '/audio/transcriptions')).toBe(false)

    await dictate.click()
    await expect(stop).toContainText('0:01')
    await stop.click()
    await expect(text).toHaveValue('dictated into the test box')
    expect(await live()).toBe(0)
  } finally {
    await cleanup(app, userData)
    await server.close()
  }
})

test('a blocked microphone explains where to allow it', async () => {
  const userData = await temporaryUserData()
  const server = await providerServer('openai-compatible')
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await configureCompatible(page, server.url, 'dictate-fixture-key-1234')
    await openPromptTest(page)

    await page.evaluate(() => {
      navigator.mediaDevices.getUserMedia = () =>
        Promise.reject(new DOMException('denied', 'NotAllowedError'))
    })

    await page.getByRole('button', { name: 'Dictate', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('The microphone is blocked')
    await expect(page.getByRole('button', { name: 'Dictate', exact: true })).toBeVisible()
  } finally {
    await cleanup(app, userData)
    await server.close()
  }
})

test('a server without a model list offers a typed id and a retry, and the saved model stays in use', async () => {
  const userData = await temporaryUserData()
  const server = await providerServer('openai-compatible')
  const broken = await providerServer('openai-compatible', { error: 'no list here' })
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await configureCompatible(page, server.url, 'first-fixture-key-1111')

    await navigate(page, 'API keys')
    await page.getByRole('button', { name: 'Add key', exact: true }).click()

    const form = page.getByRole('region', { name: 'New key' })
    const offer = form.getByRole('button', { name: 'Add without checking', exact: true })

    await form.getByRole('button', { name: 'OpenAI-compatible' }).click()
    await form.getByLabel('Name', { exact: true }).fill('LM Studio')
    await form.getByLabel('API key', { exact: true }).fill('broken-fixture-key')
    await form.getByLabel('Base URL', { exact: true }).fill(broken.url)
    await form.getByRole('button', { name: 'Add key', exact: true }).click()

    await expect(form.getByLabel('Base URL', { exact: true })).toHaveAttribute(
      'aria-invalid',
      'true',
    )

    await expect(form.getByRole('alert')).toHaveText('Model listing failed (HTTP 400)')
    await expect(form.getByLabel('Base URL', { exact: true })).toBeFocused()
    await expect(offer).toBeVisible()
    expect(await storedKeys(page)).toHaveLength(1)

    await form.getByLabel('Name', { exact: true }).fill('LM Studio local')
    await expect(offer).toHaveCount(0)
    await form.getByLabel('Name', { exact: true }).fill('LM Studio')
    await form.getByRole('button', { name: 'Add key', exact: true }).click()
    await expect(offer).toBeVisible()
    expect(await storedKeys(page)).toHaveLength(1)
    await offer.click()
    await expect(form).toHaveCount(0)

    expect(await storedKeys(page)).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'LM Studio' })]),
    )

    expect(broken.requests).toHaveLength(2)

    await navigate(page, 'Speech to text')

    await hero(page)
      .getByRole('button', { name: /^Key: E2E key/ })
      .click()

    await page.getByRole('option', { name: /LM Studio/ }).click()
    await expect(hero(page)).toContainText('Until then OpenYap uses whisper-1 with E2E key.')
    expect(await models(page)).toEqual(['whisper-1', 'cleanup-model'])
    await expect(shown(page).getByText('Could not list the models of LM Studio')).toBeVisible()
    await shown(page).getByRole('button', { name: 'Try again' }).click()
    await expect.poll(() => broken.requests.length).toBe(4)
    await expect(shown(page).getByRole('button', { name: 'Try again' })).toBeEnabled()
    await shown(page).getByLabel('Model id', { exact: true }).fill('my-whisper')
    await shown(page).getByRole('button', { name: 'Use model' }).click()
    await expect(hero(page)).toContainText('my-whisper')
    expect(await models(page)).toEqual(['my-whisper', 'cleanup-model'])
  } finally {
    await cleanup(app, userData)
    await server.close()
    await broken.close()
  }
})

test('a rejected key cannot be added or replace a saved key without checking', async () => {
  const userData = await temporaryUserData()
  const acceptedKey = 'accepted-fixture-key-1111'
  const server = await providerServer('openai-compatible', { acceptedKey })
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await configureCompatible(page, server.url, acceptedKey)
    await navigate(page, 'API keys')
    await page.getByRole('button', { name: 'Add key', exact: true }).click()

    const form = page.getByRole('region', { name: 'New key' })
    const before = await storedKeys(page)

    await form.getByRole('button', { name: 'OpenAI-compatible' }).click()
    await form.getByLabel('Name', { exact: true }).fill('Rejected')
    await form.getByLabel('API key', { exact: true }).fill('rejected-fixture-key-2222')
    await form.getByLabel('Base URL', { exact: true }).fill(server.url)
    await form.getByRole('button', { name: 'Add key', exact: true }).click()
    await expect(form.getByRole('alert')).toContainText('rejected this API key')

    await expect(form.getByLabel('API key', { exact: true })).toHaveAttribute(
      'aria-invalid',
      'true',
    )

    await expect(form.getByRole('button', { name: 'Add without checking' })).toHaveCount(0)
    expect(await storedKeys(page)).toEqual(before)
    await form.getByRole('button', { name: 'Cancel', exact: true }).click()

    await page.getByRole('button', { name: 'Actions for E2E key' }).click()
    await page.getByRole('menuitem', { name: 'Replace key…' }).click()
    await page.getByLabel('New key', { exact: true }).fill('rejected-fixture-key-2222')
    await page.getByRole('button', { name: 'Replace', exact: true }).click()
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('rejected this API key')
    await expect(page.getByRole('button', { name: 'Replace without checking' })).toHaveCount(0)
    expect(await storedKeys(page)).toEqual(before)
  } finally {
    await cleanup(app, userData)
    await server.close()
  }
})

test('a key can be replaced without checking when its server cannot list models', async () => {
  const userData = await temporaryUserData()
  const server = await providerServer('openai-compatible', { error: 'no list here' })
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await configureCompatible(page, server.url, 'first-fixture-key-1111')
    await navigate(page, 'API keys')

    const before = await storedKeys(page)

    await page.getByRole('button', { name: 'Actions for E2E key' }).click()
    await page.getByRole('menuitem', { name: 'Replace key…' }).click()

    const dialog = page.getByRole('dialog')
    const offer = dialog.getByRole('button', { name: 'Replace without checking' })

    await dialog.getByLabel('New key', { exact: true }).fill('replacement-fixture-key-2222')
    await dialog.getByRole('button', { name: 'Replace', exact: true }).click()
    await expect(dialog.getByRole('alert')).toHaveText('Model listing failed (HTTP 400)')
    await expect(offer).toBeVisible()
    expect(await storedKeys(page)).toEqual(before)
    await dialog.getByLabel('New key', { exact: true }).fill('replacement-fixture-key-3333')
    await expect(offer).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Replace', exact: true }).click()
    await expect(offer).toBeVisible()

    const requests = server.requests.length

    await offer.click()
    await expect(dialog).toHaveCount(0)
    await expect(shown(page).locator('[data-slot="item"]')).toContainText('••••3333')

    expect(await storedKeys(page)).toEqual([
      expect.objectContaining({ ref: before[0]?.ref, lastFour: '3333' }),
    ])

    expect(server.requests).toHaveLength(requests)
    expect(await models(page)).toEqual(['whisper-1', 'cleanup-model'])
    await page.reload()
    await navigate(page, 'API keys')
    await expect(shown(page).locator('[data-slot="item"]')).toContainText('••••3333')
  } finally {
    await cleanup(app, userData)
    await server.close()
  }
})

test('an edit during a key check drops that check', async () => {
  const userData = await temporaryUserData()
  let held = Promise.resolve()
  let release = (): void => undefined

  const hold = () => {
    held = new Promise((resolve) => {
      release = resolve
    })
  }

  const server = await providerServer('openai-compatible', { beforeModels: () => held })
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await configureCompatible(page, server.url, 'first-fixture-key-1111')
    await navigate(page, 'API keys')
    await page.getByRole('button', { name: 'Add key', exact: true }).click()

    const form = page.getByRole('region', { name: 'New key' })
    const add = form.getByRole('button', { name: 'Add key', exact: true })

    await form.getByRole('button', { name: 'OpenAI-compatible' }).click()
    await form.getByLabel('Name', { exact: true }).fill('Held')
    await form.getByLabel('API key', { exact: true }).fill('held-fixture-key-2222')
    await form.getByLabel('Base URL', { exact: true }).fill(server.url)
    hold()
    await add.click()
    await expect(form.getByRole('button', { name: 'Checking key…' })).toBeDisabled()
    await form.getByLabel('Name', { exact: true }).fill('Edited')
    await expect(add).toBeEnabled()
    release()
    await add.click()
    await expect(form).toHaveCount(0)

    const names = (await storedKeys(page)).map((key) => key.name)

    expect(names).toContain('Edited')
    expect(names).not.toContain('Held')

    await page.getByRole('button', { name: 'Actions for E2E key' }).click()
    await page.getByRole('menuitem', { name: 'Replace key…' }).click()

    const dialog = page.getByRole('dialog')
    const replace = dialog.getByRole('button', { name: 'Replace', exact: true })

    await dialog.getByLabel('New key', { exact: true }).fill('replacement-fixture-key-3333')
    hold()
    await replace.click()
    await expect(dialog.getByRole('button', { name: 'Checking key…' })).toBeDisabled()
    await dialog.getByLabel('New key', { exact: true }).fill('replacement-fixture-key-4444')
    await expect(replace).toBeEnabled()
    release()
    await replace.click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByText('E2E key now ends in 4444')).toBeVisible()
    await expect(page.getByText('E2E key now ends in 3333')).toHaveCount(0)

    expect(await storedKeys(page)).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'E2E key', lastFour: '4444' })]),
    )
  } finally {
    release()
    await cleanup(app, userData)
    await server.close()
  }
})

test('an unreadable stored key is shown, is not offered, and can be deleted', async () => {
  const userData = await temporaryUserData()

  await writeFile(
    join(userData, 'secrets.json'),
    JSON.stringify({ [crypto.randomUUID()]: Buffer.from('unreadable').toString('base64') }),
  )

  const server = await providerServer('openai-compatible')
  const app = await launch(userData)

  try {
    const page = await windowByTitle(app, 'OpenYap')

    await openOnboardingStep(page, 'Models Required')
    await hero(page).getByRole('button', { name: 'Choose a key' }).click()

    await expect(page.getByRole('option', { name: /Stored key/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    )

    await page.keyboard.press('Escape')
    await configureCompatible(page, server.url, 'replacement-fixture-1234', ['Transcription'])
    await navigate(page, 'Speech to text')
    await expect(hero(page).getByRole('button', { name: /^Key: E2E key/ })).toBeVisible()
    await navigate(page, 'API keys')
    await expect(shown(page).getByText('Delete it and add it again.')).toBeVisible()
    await page.getByRole('button', { name: 'Actions for Stored key' }).click()
    await expect(page.getByRole('menuitem', { name: /Replace key/ })).toBeDisabled()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await expect(shown(page).locator('[data-slot="item"]')).toHaveCount(1)
    await expect(shown(page).locator('[data-slot="item"]')).toContainText('••••1234')
  } finally {
    await cleanup(app, userData)
    await server.close()
  }
})
