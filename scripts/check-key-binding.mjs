import { readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const path = 'src/main/secrets/store.ts'
const source = readFileSync(path, 'utf8')
const marker = 'if (!keyMatches(binding, source))'
if (!source.includes(marker)) throw new Error('STALE key-binding mutant')
try {
  writeFileSync(path, source.replace(marker, 'if (false)'))
  const result = spawnSync('pnpm', ['test', 'src/main/secrets/store.test.ts', '-t', 'a stored key refuses another provider or origin before decrypting'], { encoding: 'utf8' })
  if (result.status === 0 || !`${result.stdout}${result.stderr}`.includes('promise resolved')) throw new Error(`MISSED key-binding mutant\n${result.stdout}\n${result.stderr}`)
  console.log('CAUGHT key-binding mismatch refusal: test rejects a decrypted key sent to the wrong provider')
} finally {
  writeFileSync(path, source)
}
