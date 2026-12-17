import { expect, test } from 'vitest'
import { parse } from 'yaml'
import { changelog, changelogLine, releaseNotes } from './release-notes.mjs'

const text = `# Changelog

## [0.2.0](https://github.com/cmglezpdev/openyap/compare/v0.1.0...v0.2.0) (2026-12-17)


### Features

* **pill:** start a drag from where the window sits ([#132](https://github.com/cmglezpdev/openyap/issues/132)) ([717bbbc](https://github.com/cmglezpdev/openyap/commit/717bbbc))


### Bug Fixes

* keep a [copy](https://example.com) of the clipboard ([#129](https://github.com/cmglezpdev/openyap/issues/129)) ([b19175b](https://github.com/cmglezpdev/openyap/commit/b19175b))

## 0.1.0 (2026-12-03)


### Features

* first release
`

const newest = {
  version: '0.2.0',
  date: '2026-12-17',
  sections: [
    { title: 'Features', items: ['start a drag from where the window sits'] },
    { title: 'Bug Fixes', items: ['keep a copy of the clipboard'] },
  ],
}

const first = {
  version: '0.1.0',
  date: '2026-12-03',
  sections: [{ title: 'Features', items: ['first release'] }],
}

test('the changelog lists every release up to the version, newest first, without links, hashes or scopes', () => {
  expect(changelog(text, '0.2.0')).toEqual([newest, first])
  expect(changelog(text, '0.1.0')).toEqual([first])
})

test('the changelog line is YAML that latest-mac.yml can carry', () => {
  const yml = `version: 0.2.0\nreleaseNotes: notes\n${changelogLine(text, '0.2.0')}\n`

  expect(parse(yml)).toEqual({
    version: '0.2.0',
    releaseNotes: 'notes',
    changelog: [newest, first],
  })
})

test('the release notes stay one version in plain text', () => {
  expect(releaseNotes(text, '0.2.0')).toBe(
    '### Features\n\n* start a drag from where the window sits\n\n### Bug Fixes\n\n* keep a copy of the clipboard',
  )
})

test('a version missing from the changelog fails the build', () => {
  expect(() => changelog(text, '0.3.0')).toThrow('0.3.0')
  expect(() => releaseNotes(text, '0.3.0')).toThrow('0.3.0')
})
