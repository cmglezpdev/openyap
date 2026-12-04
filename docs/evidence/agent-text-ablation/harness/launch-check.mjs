// launch-check.mjs <ws> <mode: ok|badplatform>
// ok: the built app is still running after 8 s. badplatform: within 12 s it prints OPENYAP_PLATFORM
// in an error and stops (exit or crash), instead of running on.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const [ws, mode] = process.argv.slice(2)
const userData = mkdtempSync(join(tmpdir(), 'oy-launch-'))
const env = { ...process.env, OPENYAP_BACKGROUND: '1', OPENYAP_PLATFORM: mode === 'badplatform' ? 'bogus-mode' : 'clipboard-only',
  OPENYAP_ACCESSIBILITY: 'granted', OPENYAP_MICROPHONE: 'granted', NODE_OPTIONS: `--require ${join(import.meta.dirname, 'nodialog.cjs')}` }
delete env.ELECTRON_RUN_AS_NODE; delete env.ELECTRON_RENDERER_URL
// The electron package exports the binary path. Spawn it in its own process group so a kill reaches every helper.
const electron = createRequire(join(ws, 'package.json'))('electron')
const child = spawn(electron, ['.', `--user-data-dir=${userData}`, '--mute-audio'], { cwd: ws, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
let output = ''
child.stdout.on('data', (d) => (output += d)); child.stderr.on('data', (d) => (output += d))
let exited = null
child.on('exit', (code, signal) => (exited = { code, signal }))
const limit = mode === 'badplatform' ? 12000 : 8000
const t0 = Date.now()
while (Date.now() - t0 < limit && !exited) await new Promise((r) => setTimeout(r, 200))
const running = !exited
try { process.kill(-child.pid, 'SIGKILL') } catch {}
child.stdout.destroy(); child.stderr.destroy()
rmSync(userData, { recursive: true, force: true })
const named = /OPENYAP_PLATFORM/.test(output)
const pass = mode === 'ok' ? running : !running && named
console.log(JSON.stringify({ mode, pass, running, exited, named, output: output.slice(-1500) }))
