import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Page } from '@playwright/test'

export async function captureEvidence(
  page: Page,
  filename: string,
  options: { fullPage?: boolean; animations?: 'disabled' } = {},
): Promise<void> {
  if (process.env.OPENYAP_WRITE_EVIDENCE !== '1') return

  await page.screenshot({ ...options, path: resolve('docs/evidence', filename) })
}

export async function writeEvidence(filename: string, contents: string): Promise<void> {
  if (process.env.OPENYAP_WRITE_EVIDENCE !== '1') return

  await writeFile(resolve('docs/evidence', filename), contents)
}
