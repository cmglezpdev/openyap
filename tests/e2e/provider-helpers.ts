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

/** Saves a key and models over IPC, then reloads the window. */
export async function configureCompatible(
  page: Page,
  url: string,
  key: string,
  roles: readonly ('Transcription' | 'Cleanup')[] = ['Transcription', 'Cleanup'],
): Promise<void> {
  await page.evaluate(
    async ({ url, key, roles }) => {
      const added = await window.openyapApp.addKey({
        name: 'E2E key',
        key,
        provider: 'openai-compatible',
        baseUrl: url,
      })

      if (!added.ok) throw new Error(added.error)

      for (const role of roles) {
        const saved = await window.openyapApp.saveModelConfig({
          role: role === 'Transcription' ? 'transcription' : 'cleanup',
          config: {
            provider: 'openai-compatible',
            baseUrl: url,
            keyRef: added.value.ref,
            model: role === 'Transcription' ? 'whisper-1' : 'cleanup-model',
          },
        })

        if (!saved.ok) throw new Error(saved.error)
      }
    },
    { url, key, roles },
  )

  await page.reload()
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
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
