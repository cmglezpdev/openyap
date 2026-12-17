/** Every way the history file refuses to open. */
export const storageErrors = {
  noVersion: () => new Error('The history file has no version'),
  newerVersion: () => new Error('A newer version of OpenYap wrote the history file'),
  damaged: () =>
    Object.assign(new Error('The history file failed its check'), { code: 'SQLITE_CORRUPT' }),
}
