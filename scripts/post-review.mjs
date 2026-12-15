// Posts the findings of `claude -p "/code-review ..." --output-format json` on a pull request as one review.
// Usage: node scripts/post-review.mjs <review.json>
// Env: GH_TOKEN, GITHUB_REPOSITORY, PR_NUMBER, HEAD_SHA, RUN_URL.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const severities = ['important', 'pre_existing', 'nit']

// GitHub refuses a review body over 65,536 characters.
const bodyLimit = 60_000

const valid = (item) =>
  typeof item?.file === 'string' &&
  Number.isInteger(item.line) &&
  item.line > 0 &&
  severities.includes(item.severity) &&
  typeof item.summary === 'string' &&
  typeof item.failure_scenario === 'string'

// A path from the repository root, as the diff names files.
const relative = (file) => {
  const root = `${process.env.GITHUB_WORKSPACE ?? process.cwd()}/`

  return file.startsWith(root) ? file.slice(root.length) : file.replace(/^\.\//, '')
}

/**
 * The findings in the review's answer, from its last ```json block, and how many malformed ones it
 * left out. Null when there is no block or it is not a JSON array.
 */
export function parseFindings(text) {
  const answer = String(text ?? '')
  const blocks = [...answer.matchAll(/^[ \t]*```json[ \t]*\n([\s\S]*?)\n[ \t]*```[ \t]*$/gm)]
  const block = blocks.at(-1)

  // A later fence that never closed means the answer was cut, and an earlier block is not the list.
  if (!block || /^[ \t]*```json/m.test(answer.slice(block.index + block[0].length))) return null

  const last = block[1]

  let items

  try {
    items = JSON.parse(last)
  } catch {
    return null
  }

  if (!Array.isArray(items)) return null

  const findings = items.filter(valid).map((item) => ({ ...item, file: relative(item.file) }))

  return { findings, dropped: items.length - findings.length }
}

/** The lines of the new file that a unified diff patch shows, so a review comment can sit on them. */
export function commentableLines(patch) {
  const lines = new Set()
  let line = 0

  for (const text of String(patch ?? '').split('\n')) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text)

    if (hunk) line = Number(hunk[1])
    else if (line === 0 || text === '' || text.startsWith('-') || text.startsWith('\\')) continue
    else lines.add(line++)
  }

  return lines
}

const label = { important: 'Important', pre_existing: 'Pre-existing', nit: 'Nit' }

// A zero-width space after each @ outside code keeps a quoted mention from notifying anyone.
const quiet = (text) =>
  text
    .split(/(`[^`]*`)/)
    .map((part, index) => (index % 2 ? part : part.replaceAll('@', '@\u200b')))
    .join('')

const describe = (finding) =>
  quiet(
    `**${label[finding.severity]}.** ${finding.summary}\n\nFailure scenario: ${finding.failure_scenario}`,
  )

const listed = (finding) => `- \`${finding.file}:${finding.line}\` ${describe(finding)}`

/**
 * One review for the findings. A finding on a line the diff shows becomes an inline comment, unless an
 * earlier review already commented on that line. Any other finding goes in the review body, which
 * stops at GitHub's size limit and points to the run for the rest.
 */
export function buildReview({ findings, dropped = 0, files, posted, run }) {
  const shown = new Map(files.map((file) => [file.filename, commentableLines(file.patch)]))
  const comments = []
  const elsewhere = []
  let repeated = 0

  for (const finding of findings) {
    if (posted.has(`${finding.file}:${finding.line}`)) repeated++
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

  const notes = [
    ...(repeated ? [`${repeated} already posted on the same line.`] : []),
    ...(dropped
      ? [`${dropped} malformed ${dropped === 1 ? 'finding' : 'findings'} left out. See ${run}.`]
      : []),
  ]

  const verdict = fresh
    ? `Verdict (code): ${fresh} new ${fresh === 1 ? 'finding' : 'findings'}`
    : 'Verdict (code): no findings'

  const items = []
  let size = [...notes, verdict].join('\n\n').length + 200

  for (const [index, finding] of elsewhere.entries()) {
    const item = listed(finding)

    if (size + item.length > bodyLimit) {
      items.push(`${elsewhere.length - index} more in the run log: ${run}`)
      break
    }

    items.push(item)
    size += item.length + 2
  }

  return { body: [...notes, ...items, verdict].join('\n\n'), comments }
}

async function github(path, init = {}) {
  const response = await fetch(`${process.env.GITHUB_API_URL ?? 'https://api.github.com'}${path}`, {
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

// A review with no commit_id lands on the PR's latest commit, so it still posts after a force-push.
const postOnLatest = (body) =>
  github(`/repos/${process.env.GITHUB_REPOSITORY}/pulls/${process.env.PR_NUMBER}/reviews`, {
    method: 'POST',
    body: JSON.stringify({ event: 'COMMENT', body }),
  })

function read(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

async function main() {
  const { GITHUB_REPOSITORY: repo, PR_NUMBER: number, HEAD_SHA: sha, RUN_URL: run } = process.env
  const result = read(process.argv[2])
  const parsed = result && !result.is_error ? parseFindings(result.result) : null
  const pull = `/repos/${repo}/pulls/${number}`

  console.log(result?.result ?? 'The review left no answer.')

  const post = (review) =>
    github(`${pull}/reviews`, {
      method: 'POST',
      body: JSON.stringify({ commit_id: sha, event: 'COMMENT', ...review }),
    })

  if (!parsed) {
    await post({
      body: `The review gave no findings list. See ${run}.\n\nVerdict (code): incomplete`,
    })

    process.exit(1)
  }

  const files = await all(`${pull}/files`)

  // An outdated comment has no line on the current diff, so it cannot hide a new finding.
  const posted = new Set(
    (await all(`${pull}/comments`))
      .filter((comment) => comment.user?.login === 'github-actions[bot]' && comment.line !== null)
      .map((comment) => `${comment.path}:${comment.line}`),
  )

  const review = buildReview({ ...parsed, files, posted, run })

  try {
    await post(review)
  } catch (error) {
    // GitHub refuses the whole review with 422 when one inline line no longer resolves.
    if (!String(error).includes('HTTP 422')) throw error

    console.error(error)
    await postOnLatest(buildReview({ ...parsed, files: [], posted, run }).body)
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    await main()
  } catch (error) {
    console.error(error)

    await postOnLatest(
      `Posting the review failed. See ${process.env.RUN_URL}.\n\nVerdict (code): incomplete`,
    ).catch(console.error)

    process.exit(1)
  }
}
