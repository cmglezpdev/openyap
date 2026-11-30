import { expect, test, vi } from 'vitest'
import { mediaPlaying } from './media-playing'

const exec = vi.hoisted(() =>
  vi.fn<
    (
      file: string,
      args: string[],
      options: { timeout: number },
      callback: (error: Error | null, stdout: string) => void,
    ) => void
  >(),
)

vi.mock('node:child_process', () => ({ execFile: exec }))

test.each([
  { stdout: 'true\n', error: null, playing: true },
  { stdout: 'false\n', error: null, playing: false },
  { stdout: 'unexpected', error: null, playing: false },
  { stdout: 'true', error: new Error('timeout'), playing: false },
])(
  'the osascript read parses $stdout with error $error as $playing',
  async ({ stdout, error, playing }) => {
    exec.mockImplementation((_file, _args, _options, callback) => {
      callback(error, stdout)
    })

    expect(await mediaPlaying()).toBe(playing)

    expect(exec).toHaveBeenLastCalledWith(
      '/usr/bin/osascript',
      ['-l', 'JavaScript', '-e', expect.stringContaining('localIsPlaying')],
      { timeout: 1000 },
      expect.any(Function),
    )
  },
)
