import { readFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { parseSettings, settingsSchema } from '@shared/settings'
import type { Settings } from '@shared/settings'
import { atomicWrite } from './atomic-write'

export type SettingsStore = Awaited<ReturnType<typeof createSettingsStore>>

export async function createSettingsStore(directory: string) {
  const contents = await readFile(join(directory, 'settings.json'), 'utf8').catch(() => null)
  let current = parseSettings(contents ?? '')
  let loadedFromFile = false

  try {
    loadedFromFile = contents !== null && settingsSchema.safeParse(JSON.parse(contents)).success
  } catch {
    loadedFromFile = false
  }

  if (contents !== null && !loadedFromFile) {
    await rename(
      join(directory, 'settings.json'),
      join(directory, `settings.invalid-${Date.now()}-${crypto.randomUUID()}.json`),
    )
  }

  let writes = Promise.resolve()
  const listeners = new Set<(settings: Settings) => void>()

  return {
    get: (): Settings => structuredClone(current),
    loadedFromFile: (): boolean => loadedFromFile,
    update(patch: Partial<Settings> | ((current: Settings) => Partial<Settings>)): Promise<void> {
      writes = writes
        .catch(() => {})
        .then(async () => {
          const next = settingsSchema.parse({
            ...current,
            ...(typeof patch === 'function' ? patch(structuredClone(current)) : patch),
          })

          await atomicWrite(directory, 'settings.json', JSON.stringify(next))
          current = next

          for (const listener of [...listeners]) {
            try {
              listener(structuredClone(current))
            } catch {
              continue
            }
          }
        })

      return writes
    },
    subscribe(listener: (settings: Settings) => void): () => void {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },
    flush: (): Promise<void> => writes,
  }
}
