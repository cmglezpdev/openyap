import { spawnSync } from 'node:child_process'
import { constants } from 'node:fs'
import { copyFile, mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

// Each checkout keeps its own settings and keys in `.openyap-dev/`, so two worktrees running
// `pnpm dev` never overwrite each other's settings or the installed app's. The first run copies
// them from the installed app. History and recordings stay shared. Delete the folder to start over.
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

const result = spawnSync('electron-vite', ['dev', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, OPENYAP_CONFIG_DIR: config },
})

if (result.error) throw result.error

process.exit(result.status ?? 1)
