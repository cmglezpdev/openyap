import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openWorkspace } from './provider-helpers'
import { audioAudible } from './helpers'

export async function dictate(pill: Page): Promise<void> {
  await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
  await audioAudible(pill)
  await pill.getByRole('button', { name: 'Confirm recording', exact: true }).click()
}

export async function navigate(page: Page, name: string): Promise<void> {
  await openWorkspace(page)

  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name, exact: true })
    .click()

  await expect(page.getByRole('heading', { name, exact: true, level: 1 })).toBeVisible()
}
