import { readFile, mkdir, writeFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'

export const settingsSchema = z.object({
  pillPosition: z.object({ x: z.number().int(), y: z.number().int() }).strict().nullable(),
}).strict()
export type Settings = z.infer<typeof settingsSchema>
export const defaultSettings: Settings = { pillPosition: null }

export function parseSettings(contents: string): Settings {
  try {
    const parsed = settingsSchema.safeParse(JSON.parse(contents))
    return parsed.success ? parsed.data : { ...defaultSettings }
  } catch {
    return { ...defaultSettings }
  }
}

export async function readSettings(directory: string): Promise<Settings> {
  try {
    return parseSettings(await readFile(join(directory, 'settings.json'), 'utf8'))
  } catch {
    return { ...defaultSettings }
  }
}

export async function writeSettings(directory: string, settings: Settings): Promise<void> {
  await mkdir(directory, { recursive: true })
  const temporary = join(directory, `settings.${crypto.randomUUID()}.tmp`)
  await writeFile(temporary, JSON.stringify(settings), { mode: 0o600 })
  await rename(temporary, join(directory, 'settings.json'))
}
