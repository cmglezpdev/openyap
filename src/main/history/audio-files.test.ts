import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { sessionId } from '@shared/session'
import { saveRecording } from './audio-files'

const directories: string[] = []

afterEach(async () => {
  for (const directory of directories.splice(0))
    await rm(directory, { recursive: true, force: true })
})

test('a recording write that fails partway leaves no file behind', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-audio-'))

  directories.push(directory)

  const id = sessionId.parse(crypto.randomUUID())

  const failing: typeof writeFile = async (path, audio, options) => {
    await writeFile(path, (audio as Uint8Array).subarray(0, 2), options)
    throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' })
  }

  await expect(saveRecording(directory, id, new Uint8Array([1, 2, 3, 4]), failing)).rejects.toThrow(
    'no space left on device',
  )

  expect(await readdir(directory)).toEqual([])
})
