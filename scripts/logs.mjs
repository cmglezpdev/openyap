// Reads OpenYap's local log and prints what went wrong, with no model involved.
// Usage: pnpm logs [--days 7] [--all] [--dir <folder>]
import { readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: {
    days: { type: 'string', default: '7' },
    all: { type: 'boolean', default: false },
    dir: {
      type: 'string',
      default: join(homedir(), 'Library/Application Support/openyap/logs'),
    },
  },
})

const days = Number(values.days)

if (!Number.isInteger(days) || days < 1) {
  console.error('--days must be a whole number of 1 or more.')
  process.exit(2)
}

let names

try {
  names = readdirSync(values.dir).filter((name) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(name))
} catch {
  console.error(`No log folder at ${values.dir}. The installed OpenYap may predate the log.`)
  process.exit(2)
}

const since = new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
const files = names.filter((name) => name.slice(0, 10) >= since).sort()
const lines = []
let unreadable = 0

for (const name of files)
  for (const text of readFileSync(join(values.dir, name), 'utf8').split('\n')) {
    if (!text) continue

    try {
      lines.push(JSON.parse(text))
    } catch {
      unreadable++
    }
  }

const count = (msg) => lines.filter((line) => line.msg === msg).length
const shown = lines.filter((line) => values.all || line.level !== 'info')
const groups = new Map()

for (const line of shown) {
  const key = `${line.level.padEnd(5)}  ${line.msg}`

  groups.set(key, (groups.get(key) ?? 0) + 1)
}

const versions = [...new Set(lines.map((line) => line.version))].join(', ') || 'none'

console.log(`Log: ${values.dir}`)
console.log(`Days: ${days} (since ${since} UTC), files: ${files.length}, lines: ${lines.length}`)
console.log(`Versions: ${versions}`)

console.log(
  `Starts: ${count('OpenYap started')}, dictations delivered: ${count('Dictation delivered')}, ` +
    `without cleanup: ${count('Dictation delivered without cleanup')}, ` +
    `failed: ${count('Dictation failed')}, cancelled: ${count('Dictation cancelled')}`,
)

if (unreadable > 0) console.log(`Unreadable lines: ${unreadable}`)

const errors = lines.filter((line) => line.level === 'error').length
const warnings = lines.filter((line) => line.level === 'warn').length

console.log(`Errors: ${errors}, warnings: ${warnings}`)

if (shown.length === 0) process.exit(0)

console.log(`\nBy message (${values.all ? 'all levels' : 'warn and error'}):`)
for (const [key, total] of [...groups].sort((a, b) => b[1] - a[1]))
  console.log(`${String(total).padStart(5)}  ${key}`)

console.log('\nLatest 20:')

for (const line of shown.slice(-20)) {
  const { time, level, msg, err, ...fields } = line

  delete fields.version

  const detail = [
    err?.message,
    ...Object.entries(fields).map(([k, v]) => `${k}=${JSON.stringify(v)}`),
  ]

  console.log(
    `${new Date(time).toLocaleString()}  ${level.padEnd(5)}  ${msg}  ${detail.filter(Boolean).join('  ')}`,
  )
}
