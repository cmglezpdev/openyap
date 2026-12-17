import { copyFile, lstat, readFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { errorMessage } from '@shared/lib/error-message'
import { salvageSettings, settingsSchema } from '@shared/settings'
import type { Settings } from '@shared/settings'
import { atomicWrite } from './atomic-write'

export type SettingsStore = Awaited<ReturnType<typeof createSettingsStore>>

export async function createSettingsStore(directory: string) {
  let recovered = salvageSettings({})
  let writable = true
  const path = join(directory, 'settings.json')

  const contents = await readFile(path, 'utf8').catch(async (error: unknown) => {
    const missing =
      error instanceof Error &&
      'code' in error &&
      error.code === 'ENOENT' &&
      (await lstat(path).then(
        () => false,
        () => true,
      ))

    if (missing) return null

    const backup = `settings.invalid-${Date.now()}-${crypto.randomUUID()}.json`

    recovered = salvageSettings(null)

    try {
      await rename(path, join(directory, backup))
      await atomicWrite(directory, 'settings.json', JSON.stringify(recovered.settings))
      console.warn('Could not read settings; moved aside:', backup)
    } catch (cause) {
      writable = false

      console.warn(
        'Could not move unreadable settings aside; keeping changes in memory:',
        errorMessage(cause),
      )
    }

    return null
  })

  if (contents !== null) {
    let value: unknown

    try {
      value = JSON.parse(contents)
    } catch {
      value = null
    }

    recovered = salvageSettings(value)

    if (recovered.dropped.length > 0) {
      const backup = `settings.invalid-${Date.now()}-${crypto.randomUUID()}.json`

      await copyFile(join(directory, 'settings.json'), join(directory, backup))
      await atomicWrite(directory, 'settings.json', JSON.stringify(recovered.settings))
      console.warn('Recovered settings; dropped paths:', recovered.dropped, 'Backup:', backup)
    }
  }

  let current = recovered.settings
  let writes = Promise.resolve()
  const listeners = new Set<(settings: Settings) => void>()

  return {
    get: (): Settings => structuredClone(current),
    update(patch: Partial<Settings> | ((current: Settings) => Partial<Settings>)): Promise<void> {
      writes = writes
        .catch(() => {})
        .then(async () => {
          const next = settingsSchema.parse({
            ...current,
            ...(typeof patch === 'function' ? patch(structuredClone(current)) : patch),
          })

          if (writable) await atomicWrite(directory, 'settings.json', JSON.stringify(next))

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
