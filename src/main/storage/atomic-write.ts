import { mkdir, writeFile, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'

export async function atomicWrite(
  directory: string,
  name: string,
  contents: string | Uint8Array,
): Promise<void> {
  await mkdir(directory, { recursive: true })

  const temporary = join(directory, `${name}.${crypto.randomUUID()}.tmp`)

  try {
    await writeFile(temporary, contents, { mode: 0o600, flag: 'wx' })
    await rename(temporary, join(directory, name))
  } finally {
    await rm(temporary, { force: true })
  }
}
