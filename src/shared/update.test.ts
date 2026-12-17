import { expect, test } from 'vitest'
import { previewChangelog } from './update'
import type { ReleaseNotes } from './update'

const items = (count: number, name: string) =>
  Array.from({ length: count }, (_, index) => `${name} ${index + 1}`)

const release = (version: string, sections: ReleaseNotes['sections']): ReleaseNotes => ({
  version,
  date: '2026-12-17',
  sections,
})

test('one release shows every change when one more would only replace its link', () => {
  const preview = previewChangelog([
    release('0.8.1', [
      { title: 'Bug Fixes', items: items(1, 'fix') },
      { title: 'Performance Improvements', items: items(5, 'perf') },
    ]),
  ])

  expect(preview).toEqual({
    releases: [
      {
        version: '0.8.1',
        date: '2026-12-17',
        summary: '1 fix, 5 improvements',
        sections: [
          { title: 'Bug Fixes', items: items(1, 'fix') },
          { title: 'Performance Improvements', items: items(5, 'perf') },
        ],
        more: null,
      },
    ],
    behind: null,
    older: null,
  })
})

test('a long release shows its first five changes and names the hidden ones', () => {
  const [onlyFixes] = previewChangelog([
    release('0.8.2', [{ title: 'Bug Fixes', items: items(16, 'fix') }]),
  ]).releases

  expect(onlyFixes).toMatchObject({
    summary: '16 fixes',
    sections: [{ title: 'Bug Fixes', items: items(5, 'fix') }],
    more: '11 more fixes',
  })

  const [mixed] = previewChangelog([
    release('0.8.0', [
      { title: 'Features', items: items(4, 'feature') },
      { title: 'Bug Fixes', items: items(2, 'fix') },
      { title: 'Code Refactoring', items: items(1, 'refactor') },
    ]),
  ]).releases

  expect(mixed).toMatchObject({
    summary: '4 features, 2 fixes, 1 change',
    sections: [
      { title: 'Features', items: items(4, 'feature') },
      { title: 'Bug Fixes', items: items(1, 'fix') },
    ],
    more: '2 more changes',
  })
})

test('a user five or more releases behind sees the newest five and a count of the rest', () => {
  const versions = ['0.8.3', '0.8.2', '0.8.1', '0.8.0', '0.7.1', '0.7.0', '0.6.0']

  const preview = previewChangelog(
    versions.map((version) => release(version, [{ title: 'Features', items: ['One'] }])),
  )

  expect(preview.releases.map((entry) => entry.version)).toEqual(versions.slice(0, 5))
  expect(preview.releases[0]?.summary).toBe('1 feature')
  expect(preview.behind).toBe('7 releases behind')
  expect(preview.older).toBe('And 2 older releases')

  expect(previewChangelog(versions.slice(0, 6).map((v) => release(v, []))).older).toBe(
    'And 1 older release',
  )
})

test('an empty changelog shows nothing', () => {
  expect(previewChangelog([])).toEqual({ releases: [], behind: null, older: null })
})
