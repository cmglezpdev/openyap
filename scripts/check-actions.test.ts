import { expect, test } from 'vitest'
import { unpinnedActions } from './check-actions.mjs'

const sha = '3d3c42e5aac5ba805825da76410c181273ba90b1'

test('accepts a full SHA and a local action', () => {
  const text = `jobs:\n  a:\n    steps:\n      - uses: actions/checkout@${sha} # v7.0.1\n      - uses: ./.github/actions/x\n`

  expect(unpinnedActions('w.yml', text)).toEqual([])
})

test('rejects a tag, a branch and a short SHA', () => {
  const text = [
    'jobs:',
    '  a:',
    '    steps:',
    '      - uses: actions/checkout@v7.0.1',
    '      - name: Cache',
    '        uses: actions/cache@main',
    `      - uses: 'actions/setup-node@${sha.slice(0, 7)}'`,
  ].join('\n')

  expect(unpinnedActions('w.yml', text)).toEqual([
    'w.yml jobs.a.steps[0]: actions/checkout@v7.0.1',
    'w.yml jobs.a.steps[1]: actions/cache@main',
    'w.yml jobs.a.steps[2]: actions/setup-node@3d3c42e',
  ])
})

test('reads a flow mapping, a quoted key and a reusable workflow', () => {
  const text = [
    'jobs:',
    '  a:',
    '    steps:',
    '      - { uses: actions/checkout@main }',
    '      - "uses": actions/cache@main',
    '  b:',
    '    uses: octo/repo/.github/workflows/x.yml@v1',
  ].join('\n')

  expect(unpinnedActions('w.yml', text)).toEqual([
    'w.yml jobs.a.steps[0]: actions/checkout@main',
    'w.yml jobs.a.steps[1]: actions/cache@main',
    'w.yml jobs.b: octo/repo/.github/workflows/x.yml@v1',
  ])
})

test('ignores uses: inside a run script', () => {
  const text =
    'jobs:\n  a:\n    steps:\n      - run: |\n          echo "uses: actions/checkout@main"\n'

  expect(unpinnedActions('w.yml', text)).toEqual([])
})
