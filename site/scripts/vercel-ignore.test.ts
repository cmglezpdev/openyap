import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'

const script = resolve('site/scripts/vercel-ignore.sh')
let root: string
let source: string

// The script fetches main from GitHub. This sends that URL to the local repository.
const env = () => ({
  PATH: process.env.PATH,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_COUNT: '1',
  GIT_CONFIG_KEY_0: `url.file://${source}.insteadOf`,
  GIT_CONFIG_VALUE_0: 'https://github.com/cmglezpdev/openyap.git',
})

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, env: env() })

function commit(file: string): void {
  writeFileSync(join(source, file), `${Math.random()}`)
  git(source, 'add', '.')
  git(source, 'commit', '-qm', file)
}

/** Runs the script on a branch's first deployment, in a clone with no remote like Vercel's. */
function firstDeployment(branch: string): number | null {
  const clone = join(root, 'clone')

  git(root, 'clone', '-q', '--depth=10', '--branch', branch, `file://${source}`, clone)
  git(clone, 'remote', 'remove', 'origin')

  return spawnSync('sh', [script], {
    cwd: join(clone, 'site'),
    env: { ...env(), VERCEL_ENV: 'preview' },
  }).status
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'vercel-ignore-'))
  source = join(root, 'source')
  mkdirSync(join(source, 'site'), { recursive: true })
  git(source, 'init', '-qb', 'main')
  commit('site/page')
  git(source, 'checkout', '-qb', 'change')
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

test('a branch that leaves site/ alone is skipped, even when main changed site/ since', () => {
  commit('app')
  git(source, 'checkout', '-q', 'main')
  commit('site/page')

  expect(firstDeployment('change')).toBe(0)
})

test('a branch that changes site/ is built', () => {
  commit('site/page')

  expect(firstDeployment('change')).toBe(1)
})
