import { readdirSync } from 'node:fs'

// src/main holds one folder per feature or adapter. Only the file that wires them sits at its root.
const stray = readdirSync('src/main', { withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name !== 'index.ts' && !entry.name.startsWith('.'))
  .map((entry) => `src/main/${entry.name}`)

if (stray.length > 0) {
  console.error(
    `Move these files into the folder of their feature. AGENTS.md lists the folders.\n${stray.join('\n')}`,
  )

  process.exit(1)
}
