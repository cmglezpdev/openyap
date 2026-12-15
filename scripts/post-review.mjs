// Posts the findings of `claude -p "/code-review ..." --output-format json` on a pull request as one review.
// Usage: node scripts/post-review.mjs <review.json>
// Env: GH_TOKEN, GITHUB_REPOSITORY, PR_NUMBER, HEAD_SHA, RUN_URL.
import { existsSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const severities = ['important', 'pre_existing', 'nit']

/** The findings in the review's answer: its last ```json block. Null when there is none or it is malformed. */
export function parseFindings(text) {
  const blocks = [...String(text ?? '').matchAll(/```json\s*\n([\s\S]*?)\n\s*```/g)]
  const last = blocks.at(-1)?.[1]

  if (last === undefined) return null

  let findings

  try {
    findings = JSON.parse(last)
  } catch {
    return null
  }

  const valid =
    Array.isArray(findings) &&
    findings.every(
      (item) =>
        typeof item?.file === 'string' &&
        Number.isInteger(item.line) &&
        severities.includes(item.severity) &&
        typeof item.summary === 'string' &&
        typeof item.failure_scenario === 'string',
    )

  return valid ? findings : null
}

/** The lines of the new file that a unified diff patch shows, so a review comment can sit on them. */
export function commentableLines(patch) {
  const lines = new Set()
  let line = 0

  for (const text of String(patch ?? '').split('\n')) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text)

    if (hunk) line = Number(hunk[1])
    else if (line === 0 || text.startsWith('-') || text.startsWith('\\')) continue
    else lines.add(line++)
  }

  return lines
}

const label = { important: 'Important', pre_existing: 'Pre-existing', nit: 'Nit' }

const describe = (finding) =>
  `**${label[finding.severity]}.** ${finding.summary}\n\nFailure scenario: ${finding.failure_scenario}`

/**
 * One review for the findings. A finding on a line the diff shows becomes an inline comment, unless an
 * earlier review already commented there. Any other finding goes in the review body.
 */
export function buildReview({ findings, files, posted }) {
  const shown = new Map(files.map((file) => [file.filename, commentableLines(file.patch)]))
  const comments = []
  const elsewhere = []
  let repeated = 0

  for (const finding of findings) {
    const key = `${finding.file}:${finding.line}`

    if (posted.has(key)) repeated++
    else if (shown.get(finding.file)?.has(finding.line))
      comments.push({
        path: finding.file,
        line: finding.line,
        side: 'RIGHT',
        body: describe(finding),
      })
    else elsewhere.push(finding)
  }

  const fresh = comments.length + elsewhere.length

  const verdict = fresh
    ? `Verdict (code): ${fresh} new ${fresh === 1 ? 'finding' : 'findings'}`
    : 'Verdict (code): no findings'

  const body = [
    ...(repeated ? [`${repeated} already posted on the same line.`] : []),
    ...elsewhere.map((finding) => `- \`${finding.file}:${finding.line}\` ${describe(finding)}`),
    verdict,
  ].join('\n\n')

  return { body, comments }
}

async function github(path, init = {}) {
  const response = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${process.env.GH_TOKEN}`,
      'x-github-api-version': '2022-11-28',
    },
  })

  if (!response.ok) throw new Error(`${path}: HTTP ${response.status} ${await response.text()}`)

  return response.json()
}

async function all(path) {
  const items = []

  for (let page = 1; ; page++) {
    const batch = await github(`${path}?per_page=100&page=${page}`)

    items.push(...batch)
    if (batch.length < 100) return items
  }
}

async function main() {
  const { GITHUB_REPOSITORY: repo, PR_NUMBER: number, HEAD_SHA: sha, RUN_URL: run } = process.env
  const file = process.argv[2]
  const result = file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
  const findings = result && !result.is_error ? parseFindings(result.result) : null
  const pull = `/repos/${repo}/pulls/${number}`

  if (!findings) {
    await github(`${pull}/reviews`, {
      method: 'POST',
      body: JSON.stringify({
        commit_id: sha,
        event: 'COMMENT',
        body: `The review gave no findings list. See ${run}.\n\nVerdict (code): incomplete`,
      }),
    })

    process.exit(1)
  }

  const files = await all(`${pull}/files`)

  const posted = new Set(
    (await all(`${pull}/comments`))
      .filter((comment) => comment.user?.login === 'github-actions[bot]')
      .map((comment) => `${comment.path}:${comment.line ?? comment.original_line}`),
  )

  const review = buildReview({ findings, files, posted })

  await github(`${pull}/reviews`, {
    method: 'POST',
    body: JSON.stringify({ commit_id: sha, event: 'COMMENT', ...review }),
  })

  console.log(review.body)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main()
