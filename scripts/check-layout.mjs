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

// A file at the root of src/shared is named after its domain, and one in lib after what it does.
// Inside the folder of a domain, the folder gives schema.ts or limits.ts its meaning.
const catchAll = /^(types?|schemas?|constants?|utils?|helpers?|common|misc)\.ts$/

const vague = ['src/shared', 'src/shared/lib'].flatMap((folder) =>
  readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && catchAll.test(entry.name))
    .map((entry) => `${folder}/${entry.name}`),
)

if (vague.length > 0)
  problems.push(
    `Name these files after their domain, or move them into the folder of their domain. A helper with no domain goes in src/shared/lib, named after what it does.\n${vague.join('\n')}`,
  )

// An entity keeps every file in its folder, so no file with its name sits next to that folder.
const shared = readdirSync('src/shared', { withFileTypes: true })

const entities = shared
  .filter((entry) => entry.isDirectory() && entry.name !== 'lib')
  .map((entry) => entry.name)

const beside = shared
  .filter(
    (entry) =>
      entry.isFile() &&
      entities.some(
        (entity) => entry.name.startsWith(`${entity}.`) || entry.name.startsWith(`${entity}-`),
      ),
  )
  .map((entry) => `src/shared/${entry.name}`)

if (beside.length > 0)
  problems.push(
    `Move these files into the folder of their entity in src/shared.\n${beside.join('\n')}`,
  )

if (problems.length > 0) {
  console.error(problems.join('\n\n'))

  process.exit(1)
}
