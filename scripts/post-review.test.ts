import { expect, test } from 'vitest'
import { buildReview, commentableLines, parseFindings } from './post-review.mjs'
import type { Finding } from './post-review.mjs'

const run = 'https://github.com/o/r/actions/runs/1'

const finding = (file: string, line: number, severity: Finding['severity'] = 'important') => ({
  file,
  line,
  severity,
  summary: `${file} breaks.`,
  failure_scenario: 'A user does this.',
})

test('reads the last json block of the answer and leaves out malformed findings', () => {
  const answer = [
    'I found 1 issue.',
    '```json\n[{"file":"a.ts"}]\n```',
    '```json',
    JSON.stringify([finding('src/a.ts', 3), { ...finding('src/b.ts', 1), line: null }], null, 2),
    '```',
  ].join('\n')

  expect(parseFindings(answer)).toEqual({ findings: [finding('src/a.ts', 3)], dropped: 1 })
  expect(parseFindings('No issues.\n```json\n[]\n```')).toEqual({ findings: [], dropped: 0 })
  expect(parseFindings('```json\n[\n```')).toBeNull()
  expect(parseFindings('```json\n{}\n```')).toBeNull()
  expect(parseFindings('You have hit your limit.')).toBeNull()
  expect(parseFindings('- List:\n  ```json\n  []\n  ```')).toEqual({ findings: [], dropped: 0 })

  const quoting = {
    ...finding('scripts/post-review.mjs', 25),
    summary: 'Reads the last ```json block.',
  }

  expect(parseFindings('```json\n' + JSON.stringify([quoting], null, 2) + '\n```')).toEqual({
    findings: [quoting],
    dropped: 0,
  })

  expect(parseFindings('```json\n[]\n```\nThe list:\n```json\n[{"file":')).toBeNull()

  expect(parseFindings('```json\n' + JSON.stringify([finding('./src/a.ts', 3)]) + '\n```')).toEqual(
    {
      findings: [{ ...finding('./src/a.ts', 3), file: 'src/a.ts' }],
      dropped: 0,
    },
  )
})

test('lists the new-file lines a patch shows, context and added, not removed', () => {
  const patch = [
    '@@ -1,3 +1,3 @@',
    ' keep',
    '-old',
    '+new',
    ' keep',
    '@@ -20,2 +20,3 @@',
    ' a',
    '+b',
    ' c',
    '',
  ].join('\n')

  expect([...commentableLines(patch)]).toEqual([1, 2, 3, 20, 21, 22])
  expect(commentableLines(undefined).size).toBe(0)
})

test('comments on shown lines, puts other findings in the body and skips repeats', () => {
  const review = buildReview({
    findings: [finding('src/a.ts', 2), finding('src/a.ts', 9, 'nit'), finding('src/b.ts', 1)],
    dropped: 1,
    files: [{ filename: 'src/a.ts', patch: '@@ -1,2 +1,3 @@\n a\n+b\n c' }],
    posted: new Set(['src/b.ts:1']),
    run,
  })

  expect(review.comments).toEqual([
    {
      path: 'src/a.ts',
      line: 2,
      side: 'RIGHT',
      body: '**Important.** src/a.ts breaks.\n\nFailure scenario: A user does this.',
    },
  ])

  expect(review.body).toBe(
    [
      '1 already posted on the same line.',
      `1 malformed finding left out. See ${run}.`,
      '- `src/a.ts:9` **Nit.** src/a.ts breaks.\n\nFailure scenario: A user does this.',
      'Verdict (code): 2 new findings',
    ].join('\n\n'),
  )

  expect(buildReview({ findings: [], files: [], posted: new Set(), run }).body).toBe(
    'Verdict (code): no findings',
  )
})

test('keeps mentions from notifying and the body under the size limit', () => {
  const loud = {
    ...finding('AGENTS.md', 1, 'nit'),
    summary: 'Comment @coderabbitai review. Import `@shared/theme`.',
  }

  const long = { ...finding('src/a.ts', 1), summary: 'x'.repeat(5_000) }

  const review = buildReview({
    findings: [loud, ...Array.from({ length: 20 }, () => long)],
    files: [],
    posted: new Set(),
    run,
  })

  expect(review.body).toContain('@​coderabbitai')
  expect(review.body).not.toContain('@coderabbitai')
  expect(review.body).toContain('`@shared/theme`')
  expect(review.body.length).toBeLessThan(65_536)
  expect(review.body).toContain(`more in the run log: ${run}`)
  expect(review.body.endsWith('Verdict (code): 21 new findings')).toBe(true)
})
