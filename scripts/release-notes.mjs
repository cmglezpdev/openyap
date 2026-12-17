// Reads CHANGELOG.md for the two notes fields of latest-mac.yml.
// Usage: node scripts/release-notes.mjs [--changelog] <version> [CHANGELOG.md]
// Without --changelog it prints one version's notes as plain text, the releaseNotes field that apps up to 0.8.3 read.
// With --changelog it prints the changelog line: every release up to <version>, newest first, as one line of JSON.
// The app shows each `### Title` and its `* item` lines, so links, commit hashes and scopes are dropped here.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const usage = 'Usage: node scripts/release-notes.mjs [--changelog] <version> [CHANGELOG.md]'

// `## [0.8.3](compare link) (2026-12-17)`, or `## 0.1.0 (2026-12-03)` for the first release.
const heading = /^## \[?([^\]\s]+?)\]?(?:\([^)]*\))? \((\d{4}-\d{2}-\d{2})\)$/

const clean = (line) =>
  line
    // ([#9](…)) and ([eb6c976](…)) after each item.
    .replace(/\s*\(\[[^\]]*\]\([^)]*\)\)/g, '')
    // **desktop:** scope prefixes.
    .replace(/^\* \*\*[^*]+:\*\* /, '* ')
    // Any other link keeps its text.
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .trimEnd()

function readReleases(text) {
  const releases = []

  for (const line of text.split('\n')) {
    if (line.startsWith('## ')) {
      const match = heading.exec(line.trimEnd())

      if (!match) throw new Error(`Unreadable release heading: ${line}`)

      releases.push({ version: match[1], date: match[2], lines: [] })
    } else releases.at(-1)?.lines.push(clean(line))
  }

  return releases
}

function startOf(releases, version) {
  const start = releases.findIndex((release) => release.version === version)

  if (start === -1) throw new Error(`The changelog has no section for ${version}`)

  return start
}

export function releaseNotes(text, version) {
  const releases = readReleases(text)

  return releases[startOf(releases, version)].lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function changelog(text, version) {
  const releases = readReleases(text)

  return releases.slice(startOf(releases, version)).map(({ version, date, lines }) => {
    const sections = []

    for (const line of lines) {
      if (line.startsWith('### ')) sections.push({ title: line.slice(4).trim(), items: [] })
      else if (line.startsWith('* ')) sections.at(-1)?.items.push(line.slice(2).trim())
    }

    return { version, date, sections }
  })
}

// JSON is YAML, so this one line extends latest-mac.yml.
export const changelogLine = (text, version) =>
  `changelog: ${JSON.stringify(changelog(text, version))}`

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const asChangelog = args[0] === '--changelog'
  const [version, path = 'CHANGELOG.md'] = asChangelog ? args.slice(1) : args

  if (!version) throw new Error(usage)

  const text = readFileSync(path, 'utf8')

  process.stdout.write(
    `${asChangelog ? changelogLine(text, version) : releaseNotes(text, version)}\n`,
  )
}
