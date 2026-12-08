import { readdirSync } from 'node:fs'
import { mainFolders } from './lint-rules.mjs'

const problems = []
const entries = readdirSync('src/main', { withFileTypes: true })

// src/main holds one folder per feature or adapter. Only the file that wires them sits at its root.
const stray = entries
  .filter((entry) => entry.isFile() && entry.name !== 'index.ts' && !entry.name.startsWith('.'))
  .map((entry) => `src/main/${entry.name}`)

if (stray.length > 0)
  problems.push(
    `Move these files into the folder of their feature. AGENTS.md lists the folders.\n${stray.join('\n')}`,
  )

const named = Object.values(mainFolders).flat()
const found = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name)
const unnamed = found.filter((folder) => !named.includes(folder))
const gone = named.filter((folder) => !found.includes(folder))

if (unnamed.length > 0)
  problems.push(
    `Name these folders as a feature or an adapter in scripts/lint-rules.mjs and in AGENTS.md.\n${unnamed.map((folder) => `src/main/${folder}`).join('\n')}`,
  )

if (gone.length > 0)
  problems.push(
    `Remove these folders from scripts/lint-rules.mjs and from AGENTS.md. They no longer exist.\n${gone.map((folder) => `src/main/${folder}`).join('\n')}`,
  )

// A file in src/shared is named after its domain, or after what it does when it sits in lib.
const catchAll = /^(types?|schemas?|constants?|utils?|helpers?|common|misc)\.ts$/

const vague = readdirSync('src/shared', { withFileTypes: true, recursive: true })
  .filter((entry) => entry.isFile() && catchAll.test(entry.name))
  .map((entry) => `${entry.parentPath}/${entry.name}`)

if (vague.length > 0)
  problems.push(
    `Name these files after their domain. A helper with no domain goes in src/shared/lib, named after what it does.\n${vague.join('\n')}`,
  )

if (problems.length > 0) {
  console.error(problems.join('\n\n'))

  process.exit(1)
}
