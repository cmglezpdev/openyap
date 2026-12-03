import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import type { ProviderKind } from '@shared/settings'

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

/** Saves a key and models over IPC, so no page has to look a certain way, and reloads the window. */
export async function configureModels(
  page: Page,
  source: { provider: ProviderKind; baseUrl: string | null },
  key: string,
  models: { transcription?: string; cleanup?: string },
): Promise<void> {
  await page.evaluate(
    async ({ source, key, models }) => {
      const added = await window.openyapApp.addKey({ name: 'E2E key', key, ...source })

      if (!added.ok) throw new Error(added.error)

      for (const role of ['transcription', 'cleanup'] as const) {
        const model = models[role]

        if (!model) continue

        const saved = await window.openyapApp.saveModelConfig({
          role,
          config:
            source.provider === 'gateway'
              ? { provider: 'gateway', baseUrl: null, keyRef: added.value.ref, model }
              : {
                  provider: 'openai-compatible',
                  baseUrl: source.baseUrl,
                  keyRef: added.value.ref,
                  model,
                },
        })

        if (!saved.ok) throw new Error(saved.error)
      }
    },
    { source, key, models },
  )

  await page.reload()
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
}

export async function configureCompatible(
  page: Page,
  url: string,
  key: string,
  roles: readonly ('Transcription' | 'Cleanup')[] = ['Transcription', 'Cleanup'],
): Promise<void> {
  await configureModels(page, { provider: 'openai-compatible', baseUrl: url }, key, {
    ...(roles.includes('Transcription') ? { transcription: 'whisper-1' } : {}),
    ...(roles.includes('Cleanup') ? { cleanup: 'cleanup-model' } : {}),
  })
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

/** Page tests start from an installed workspace. First-run behavior has its own onboarding spec. */
export async function openWorkspace(page: Page): Promise<void> {
  await expect(
    page
      .getByRole('navigation', { name: 'Main', exact: true })
      .or(page.getByRole('heading', { name: 'Talk, and it types.', exact: true })),
  ).toBeVisible()

  if (await page.getByRole('navigation', { name: 'Main', exact: true }).count()) return

  await configureModels(page, { provider: 'gateway', baseUrl: null }, 'workspace-fixture-1234', {
    transcription: 'openai/whisper-1',
  })
}

export async function openOnboardingStep(page: Page, name: string): Promise<void> {
  await page.getByRole('tab', { name: 'Your own key', exact: true }).click()
  await page.getByRole('button', { name: 'Set up OpenYap', exact: true }).click()

  await page
    .getByRole('navigation', { name: 'Setup checklist' })
    .getByRole('button', { name, exact: true })
    .click()
}
