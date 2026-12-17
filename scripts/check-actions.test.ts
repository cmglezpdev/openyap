import { expect, test } from 'vitest'
import { unpinnedActions } from './check-actions.mjs'

const sha = '3d3c42e5aac5ba805825da76410c181273ba90b1'

test('accepts a full SHA and a local action', () => {
  const text = `steps:\n  - uses: actions/checkout@${sha} # v7.0.1\n  - uses: ./.github/actions/x\n`

  expect(unpinnedActions('w.yml', text)).toEqual([])
})

test('rejects a tag, a branch and a short SHA', () => {
  const text = [
    '  - uses: actions/checkout@v7.0.1',
    '    uses: actions/cache@main',
    `  - uses: 'actions/setup-node@${sha.slice(0, 7)}'`,
  ].join('\n')

  expect(unpinnedActions('w.yml', text)).toEqual([
    'w.yml:1: actions/checkout@v7.0.1',
    'w.yml:2: actions/cache@main',
    'w.yml:3: actions/setup-node@3d3c42e',
  ])
})
