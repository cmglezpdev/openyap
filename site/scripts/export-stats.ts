import { DatabaseSync } from 'node:sqlite'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import { writeFileSync } from 'node:fs'
import { aggregate } from './aggregate.ts'

const path = process.argv[2] ?? resolve(homedir(), 'Library/Application Support/openyap/openyap.db')
const updated = process.argv[3] ?? new Date().toISOString().slice(0, 10)
const db = new DatabaseSync(path, { readOnly: true })

try {
  writeFileSync(
    new URL('../src/data/stats.json', import.meta.url),
    JSON.stringify(aggregate(db, updated), null, 2) + '\n',
  )
} finally {
  db.close()
}
