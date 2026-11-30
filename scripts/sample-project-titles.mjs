import { once } from 'node:events'
import { execFile, spawn } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { expect } from '@playwright/test'

const exec = promisify(execFile)
const directory = await realpath(await mkdtemp('/tmp/oy-p5-titles-'))
const driver = join(directory, 'accessibility')
const folder = join(directory, 'p5-title-workspace')
const targets = []
const children = []
const env = { ...process.env }

delete env.ELECTRON_RUN_AS_NODE
for (const name of Object.keys(env))
  if (name.startsWith('VSCODE_') || name.startsWith('CURSOR_')) delete env[name]

async function ax(...args) {
  const { stdout } = await exec(driver, args.map(String))

  return stdout.trim() ? JSON.parse(stdout) : null
}

try {
  await exec('swiftc', [resolve('scripts/paste-accessibility.swift'), '-o', driver])
  console.log(`Native permissions: ${JSON.stringify(await ax('trust'))}`)
  await mkdir(folder)

  const file = join(folder, 'README.md')

  await writeFile(file, '')

  for (const [name, bundleId, cli] of [
    [
      'VS Code',
      'com.microsoft.VSCode',
      '/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code',
    ],
    ['Terminal', 'com.apple.Terminal', null],
  ]) {
    if (cli) {
      const data = join(directory, 'vscode-data')

      await mkdir(join(data, 'User'), { recursive: true })

      await writeFile(
        join(data, 'User/settings.json'),
        JSON.stringify({
          'security.workspace.trust.enabled': false,
          'workbench.startupEditor': 'none',
        }),
      )

      const child = spawn(
        '/Applications/Visual Studio Code.app/Contents/MacOS/Code',
        [
          '--new-window',
          '--user-data-dir',
          data,
          '--extensions-dir',
          join(directory, 'extensions'),
          folder,
          file,
        ],
        { env, stdio: ['ignore', 'pipe', 'pipe'] },
      )

      children.push(child)

      child.stdout.on('data', (data) => {
        console.log(`VS Code stdout: ${data}`)
      })

      child.stderr.on('data', (data) => {
        console.log(`VS Code stderr: ${data}`)
      })

      child.on('exit', (code, signal) => {
        console.log(`VS Code process exit: ${code}, ${signal}`)
      })
    }

    let target

    await expect
      .poll(
        async () => {
          target = (await ax('windows', bundleId)).find((window) =>
            cli ? window.title.includes('p5-title-workspace') : true,
          )

          return Boolean(target)
        },
        { timeout: 30_000 },
      )
      .toBe(true)

    if (cli) targets.push(target)

    console.log(`${name}: ${JSON.stringify(target)}`)
  }
} finally {
  for (const target of targets) {
    await ax('focus', target.bundleId, target.pid, target.title)
    await ax('key', 13)
  }

  for (const child of children) {
    if (child.exitCode !== null || child.signalCode !== null) continue

    const closed = once(child, 'close')

    child.kill()
    await closed
  }

  await rm(directory, { recursive: true, force: true })
}
