import { spawnSync } from 'node:child_process'

const result = spawnSync(
  'swift',
  ['build', '-c', 'release', '--package-path', 'native/macos-helper'],
  { stdio: 'inherit' },
)

if (result.error) throw result.error

process.exit(result.status ?? 1)
