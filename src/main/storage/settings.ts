import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseSettings, settingsSchema } from '../../shared/settings'
import type { Settings } from '../../shared/settings'
import { atomicWrite } from './atomic-write'

export type SettingsStore = Awaited<ReturnType<typeof createSettingsStore>>

export async function createSettingsStore(directory: string) {
  let current = parseSettings(await readFile(join(directory, 'settings.json'), 'utf8').catch(() => ''))
  let writes = Promise.resolve()
  return {
    get: (): Settings => structuredClone(current),
    update(patch: Partial<Settings>): Promise<void> {
      current = settingsSchema.parse({ ...current, ...patch })
      const contents = JSON.stringify(current)
      writes = writes.catch(() => {}).then(() => atomicWrite(directory, 'settings.json', contents))
      return writes
    },
    flush: (): Promise<void> => writes,
  }
}
