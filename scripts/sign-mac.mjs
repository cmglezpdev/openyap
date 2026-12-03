// electron-builder afterPack hook. Signs OpenYap.app with the self-signed certificate.
// electron-builder only signs with identities that macOS trusts, so the config sets `identity: null` and this hook signs instead.
// The certificate comes from $OPENYAP_SIGNING_DIR, or ~/.config/openyap-signing, as written by scripts/create-signing-cert.sh.
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

const run = (command, args) => execFileSync(command, args, { encoding: 'utf8' })

export default async function signMac({ appOutDir, packager, electronPlatformName }) {
  if (electronPlatformName !== 'darwin') return

  const dir = process.env.OPENYAP_SIGNING_DIR || join(homedir(), '.config/openyap-signing')
  const p12 = join(dir, 'certificate.p12')

  if (!existsSync(p12)) {
    throw new Error(`No signing certificate at ${p12}. Run scripts/create-signing-cert.sh first.`)
  }

  const password = readFileSync(join(dir, 'password'), 'utf8').trim()

  const app = join(appOutDir, `${packager.appInfo.productFilename}.app`)
  const helper = join(app, 'Contents/Resources/openyap-helper')

  // The helper is built for the host, and the app is arm64 only.
  try {
    run('lipo', [helper, '-verify_arch', 'arm64'])
  } catch {
    throw new Error(`${helper} has no arm64 slice. Build it on an Apple Silicon Mac.`)
  }

  const temp = mkdtempSync(join(tmpdir(), 'openyap-sign-'))
  const keychain = join(temp, 'signing.keychain-db')
  const keychainPassword = randomBytes(24).toString('hex')

  try {
    run('security', ['create-keychain', '-p', keychainPassword, keychain])
    run('security', ['unlock-keychain', '-p', keychainPassword, keychain])
    run('security', ['import', p12, '-k', keychain, '-P', password, '-T', '/usr/bin/codesign'])

    // Lets codesign use the key without a keychain prompt.
    run('security', [
      'set-key-partition-list',
      '-S',
      'apple-tool:,apple:',
      '-s',
      '-k',
      keychainPassword,
      keychain,
    ])

    // On macOS 26, codesign finds an identity only in a keychain on the search list, even with --keychain.
    // delete-keychain below takes it off the list again.
    const searchList = [...run('security', ['list-keychains', '-d', 'user']).matchAll(/"(.+)"/g)]

    run('security', [
      'list-keychains',
      '-d',
      'user',
      '-s',
      keychain,
      ...searchList.map(([, path]) => path),
    ])

    const identity = /\b([0-9A-F]{40})\b/.exec(
      run('security', ['find-identity', '-p', 'codesigning', keychain]),
    )?.[1]

    if (!identity) throw new Error(`${p12} holds no code signing identity`)

    const sign = (path, ...extra) =>
      run('codesign', [
        '--force',
        '--sign',
        identity,
        '--keychain',
        keychain,
        '--timestamp=none',
        ...extra,
        path,
      ])

    // --deep skips executables in Contents/Resources, so the helper is signed on its own first.
    sign(helper, '--identifier', `${packager.appInfo.id}.macos-helper`)

    sign(app, '--deep')
    run('codesign', ['--verify', '--deep', '--strict', app])
  } finally {
    try {
      run('security', ['delete-keychain', keychain])
    } finally {
      rmSync(temp, { recursive: true, force: true })
    }
  }
}
