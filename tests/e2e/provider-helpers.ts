import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'

export async function saveClipboard(app: ElectronApplication) {
  const saved = await app.evaluate(async ({ clipboard }) =>
    Promise.all(
      (await clipboard.read()).map((item) =>
        Promise.all(
          item.types.map(async (type) => {
            const value = await item.getType(type)

            return value instanceof Blob
              ? {
                  type,
                  kind: 'blob' as const,
                  data: Buffer.from(await value.arrayBuffer()).toString('base64'),
                }
              : { type, kind: 'bookmark' as const, data: value }
          }),
        ),
      ),
    ),
  )

  await app.evaluate(async ({ clipboard }) => {
    await clipboard.writeText('OpenYap E2E clipboard sentinel')
  })

  return saved
}

export async function restoreClipboard(
  app: ElectronApplication,
  saved: Awaited<ReturnType<typeof saveClipboard>>,
): Promise<void> {
  await app.evaluate(async ({ clipboard, ClipboardItem }, items) => {
    const values = items.filter((item) => item.length > 0)

    if (!values.length) {
      clipboard.clear()

      return
    }

    await clipboard.write(
      values.map(
        (item) =>
          new ClipboardItem(
            Object.fromEntries(
              item.map((value) => [
                value.type,
                value.kind === 'bookmark'
                  ? value.data
                  : new Blob([Uint8Array.from(Buffer.from(value.data, 'base64'))]),
              ]),
            ),
          ),
      ),
    )
  }, saved)
}

export async function configureCompatible(
  page: Page,
  url: string,
  key: string,
  roles: readonly ('Transcription' | 'Cleanup')[] = ['Transcription', 'Cleanup'],
): Promise<void> {
  for (const role of roles) {
    const card = page.locator(`[data-slot="card"][aria-label="${role}"]`)

    await card.getByLabel('Provider', { exact: true }).selectOption('openai-compatible')
    await card.getByLabel('Base URL', { exact: true }).fill(url)
    if (role === 'Transcription') {
      await card.getByLabel('New API key', { exact: true }).fill(key)
      await card.getByRole('button', { name: 'Add key', exact: true }).click()

      await expect
        .poll(() =>
          card
            .getByLabel('New API key', { exact: true })
            .evaluate((input) => input instanceof HTMLInputElement && input.value.length === 0),
        )
        .toBe(true)
    } else
      await card
        .getByLabel('Stored key', { exact: true })
        .selectOption({ label: `••••${key.slice(-4)}` })

    await card.getByRole('button', { name: 'Load models', exact: true }).click()
    await expect(card.locator('datalist option')).toHaveCount(2)

    await card
      .getByLabel('Model', { exact: true })
      .fill(role === 'Transcription' ? 'whisper-1' : 'cleanup-model')

    await card.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(card.getByRole('status')).toHaveText('Saved')
    await expect(card.getByRole('button', { name: 'Save', exact: true })).toBeEnabled()
  }
}

export async function keyMatches(directory: string, key: string): Promise<string[]> {
  const matches: string[] = []

  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)

    if (entry.isDirectory()) matches.push(...(await keyMatches(path, key)))
    else if (entry.isFile()) {
      try {
        if ((await readFile(path)).includes(Buffer.from(key))) matches.push(path)
      } catch (error) {
        if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
      }
    }
  }

  return matches
}
