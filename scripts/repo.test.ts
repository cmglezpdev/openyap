import {
  existsSync,
  globSync,
  lstatSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
} from 'node:fs'
import { dirname, isAbsolute, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { e2eTitles, unusedUiExports } from './repo-source.mjs'

const read = (file: string) => readFileSync(file, 'utf8')

test('each skill has a relative Claude symlink and matching invocation policies', () => {
  const list = (dir: string) => (existsSync(dir) ? readdirSync(dir).sort() : [])
  const skills = list('.agents/skills')
  const links = list('.claude/skills')

  expect(
    links,
    'Keep the skill folders in .agents/skills and link each from .claude/skills. Remove dangling links.',
  ).toEqual(skills)

  for (const name of skills) {
    const link = `.claude/skills/${name}`
    const skill = `.agents/skills/${name}`

    expect(lstatSync(link).isSymbolicLink(), `${link}: use a relative symlink to ${skill}.`).toBe(
      true,
    )

    expect(isAbsolute(readlinkSync(link)), `${link}: use a relative symlink.`).toBe(false)
    expect(realpathSync(link)).toBe(realpathSync(skill))

    const disabled = /^disable-model-invocation:\s*true\s*$/m.test(
      read(`${skill}/SKILL.md`).split('---')[1] ?? '',
    )

    const policy = `${skill}/agents/openai.yaml`

    const implicitDisabled =
      existsSync(policy) && /^\s*allow_implicit_invocation:\s*false\s*$/m.test(read(policy))

    expect(
      implicitDisabled,
      `${skill}: user-only skills need both disable-model-invocation: true in SKILL.md and policy.allow_implicit_invocation: false in agents/openai.yaml.`,
    ).toBe(disabled)
  }
})

const roots = /^(?:src|scripts|tests|native|resources|docs|site|\.agents|\.claude|\.github)\//

const rootFile =
  /^(?:AGENTS\.md|CLAUDE\.md|README\.md|LICENSE|package\.json|pnpm-lock\.yaml|tsconfig\.json|[\w.-]+\.config\.[\w]+|\.[\w.-]+\.(?:json|yaml))$/

function repoPath(raw: string, source: string, link: boolean): string | null {
  const value = raw.replace(/^<([^>]+)>$/, '$1').replace(/:\d+(?:-\d+)?$/, '')

  if (!value || /[*?{}<>]|^[a-z]+:|^[/~]|\s/i.test(value)) return null

  const path = value.split('#')[0]

  if (!path) return null

  const target =
    roots.test(path) || rootFile.test(path)
      ? path
      : link || path.startsWith('./') || path.startsWith('../')
        ? resolve(dirname(source), path)
        : null

  if (!target) return null
  if (
    /^docs\/(?:evidence|prototypes)(?:\/|$)/.test(target) ||
    /\/docs\/(?:evidence|prototypes)(?:\/|$)/.test(target)
  )
    return null

  const relative = resolve(dirname(source), path)

  return existsSync(relative) ? relative : target
}

test('repository paths in instructions point to existing files', () => {
  const files = [
    'AGENTS.md',
    'README.md',
    ...globSync('docs/*.md'),
    ...(existsSync('.agents/skills') ? globSync('.agents/skills/**/*.md') : []),
  ]

  const missing: string[] = []

  for (const file of files) {
    const lines = read(file).split('\n')

    lines.forEach((line, index) => {
      const candidates = [...line.matchAll(/`([^`\n]+)`/g)].map((match) => ({
        value: match[1]!,
        link: false,
      }))

      candidates.push(
        ...[...line.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)].map((match) => ({
          value: match[1]!,
          link: true,
        })),
      )

      for (const { value, link } of candidates) {
        const path = repoPath(value, file, link)

        if (path && !existsSync(path)) missing.push(`${file}:${index + 1}: ${value}`)
      }
    })
  }

  expect(missing, `Fix or remove these missing repository paths:\n${missing.join('\n')}`).toEqual(
    [],
  )
})

test('CodeRabbit lists each decision record and only existing files', () => {
  const guidelines = read('.coderabbit.yaml').split(/^  code_guidelines:\s*$/m)[1] ?? ''

  const listed = [...guidelines.matchAll(/^\s*- files:\s*['"]?([^'"\n]+)['"]?\s*$/gm)].map(
    (match) => match[1]!,
  )

  const decisions = globSync('docs/decisions/*.md')

  expect(
    decisions.filter((file) => !listed.includes(file)),
    'Add each decision to knowledge_base.code_guidelines.filePatterns in .coderabbit.yaml.',
  ).toEqual([])

  expect(
    listed.filter((file) => !existsSync(file)),
    'Remove missing files from knowledge_base.code_guidelines in .coderabbit.yaml.',
  ).toEqual([])
})

const e2eProofs = {
  'the built app opens an OpenYap window': 'The built app starts.',
  'one quit request from macOS ends the process on a first run': 'The built app quits.',
  'the packaged Settings CSP blocks inline scripts and renderer network access':
    'The packaged Content Security Policy holds.',
  'permission handlers allow audio in both windows and deny the camera':
    'Electron permission handlers hold.',
  'a new user adds an encrypted key, chooses models and keeps their first dictation after reload':
    'A first run reaches a delivered dictation.',
  'saving models enables the pill, and a dictation that finishes first still waits for the one spoken before it':
    'Overlapping dictations arrive in spoken order.',
  'a failed transcription survives a restart and Retry recovers its text from saved audio':
    'A failed dictation survives a restart.',
  'the real helper rejects malformed input, dispatches unknown commands and exits at EOF':
    'The real Swift helper speaks its protocol.',
  'the real helper answers hotkeys requests on their own queue and exits at EOF':
    'The real Swift helper speaks its hotkey protocol.',
  'the production Swift matcher preserves Hold and swallowing while Cancel is armed or disarmed':
    'The real Swift helper preserves its key protocol.',
}

test('e2e tests prove only behavior that needs the built app or Swift helper', () => {
  const titles: string[] = []

  for (const file of globSync('tests/e2e/*.spec.ts')) titles.push(...e2eTitles(file))

  expect(
    titles.sort(),
    'Put logic in vitest and user actions in a verify-openyap feature recipe. E2E is only for startup, quit, CSP, permissions, first dictation, ordering, restart recovery and the Swift protocol; changes require a proof and reason in scripts/repo.test.ts.',
  ).toEqual(Object.keys(e2eProofs).sort())
})

test('every UI export has a renderer consumer', () => {
  const unused = unusedUiExports()

  expect(
    unused,
    `Delete unused UI exports and their unused implementation:\n${unused.map(({ file, name }) => `${file}: ${name}`).join('\n')}`,
  ).toEqual([])
})
