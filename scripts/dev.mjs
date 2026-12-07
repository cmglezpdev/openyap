import { execFileSync, spawnSync } from 'node:child_process'
import { constants, existsSync } from 'node:fs'
import { copyFile, mkdir, rename, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// Each checkout keeps its own settings, keys, history database and recordings in `.openyap-dev/`,
// so two worktrees running `pnpm dev` never overwrite each other's data or the installed app's.
// The first run copies them from the installed app. Delete the folder to start over.
const config = resolve('.openyap-dev')
const installed = join(homedir(), 'Library/Application Support/OpenYap')

await mkdir(config, { recursive: true, mode: 0o700 })

for (const file of ['settings.json', 'secrets.json']) {
  await copyFile(join(installed, file), join(config, file), constants.COPYFILE_EXCL).catch(
    (error) => {
      if (error.code !== 'EEXIST' && error.code !== 'ENOENT') throw error
    },
  )
}

// An interrupted copy keeps its .partial name, so the next run copies again.
async function copyOnce(name, copy) {
  const from = join(installed, name)
  const to = join(config, name)

  if (existsSync(to) || !existsSync(from)) return

  await rm(`${to}.partial`, { recursive: true, force: true })
  copy(from, `${to}.partial`)
  await rename(`${to}.partial`, to)
}

// VACUUM INTO copies the rows the running app still holds in openyap.db-wal.
await copyOnce('openyap.db', (from, to) => {
  const db = new DatabaseSync(from, { readOnly: true })

  try {
    db.prepare('VACUUM INTO ?').run(to)
  } finally {
    db.close()
  }
})

// `cp -c` makes APFS clones, so the copied audio takes no extra disk.
await copyOnce('recordings', (from, to) => execFileSync('cp', ['-cR', from, to]))

const result = spawnSync('electron-vite', ['dev', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, OPENYAP_CONFIG_DIR: config },
})

if (result.error) throw result.error

process.exit(result.status ?? 1)
