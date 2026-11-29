import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { keyRef } from '../../shared/settings'
import { createSecretStore } from './store'
import { testCipher } from './test-cipher'

test('secret storage encrypts keys atomically with mode 0600, derives lastFour, and retains only used refs', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-secrets-'))
  const cipher = testCipher()
  try {
    const store = createSecretStore({ directory, cipher })
    const [first, second] = await Promise.all([store.add('secret-first-1234'), store.add('secret-second-5678')])
    expect(await store.list()).toEqual([{ ref: first, lastFour: '1234' }, { ref: second, lastFour: '5678' }])
    const file = join(directory, 'secrets.json')
    expect((await stat(file)).mode & 0o777).toBe(0o600)
    const contents = await readFile(file, 'utf8')
    expect(contents).not.toContain('secret-first-1234')
    expect(contents).toContain('lastFour')
    expect(await createSecretStore({ directory, cipher }).read(first)).toBe('secret-first-1234')
    await store.retain([second])
    await expect(store.read(first)).rejects.toThrow('Stored key is missing')
    expect(await store.read(second)).toBe('secret-second-5678')
    expect(Object.keys(JSON.parse(await readFile(file, 'utf8')))).toEqual([second])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('unavailable encryption refuses to add a key with no plaintext fallback', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-secrets-'))
  try {
    const store = createSecretStore({ directory, cipher: { ...testCipher(), isAvailable: () => false } })
    await expect(store.add('do-not-store-me')).rejects.toThrow('Secure key storage is unavailable')
    await expect(readFile(join(directory, 'secrets.json'))).rejects.toThrow()
    await expect(store.read(keyRef.parse(crypto.randomUUID()))).rejects.toThrow('Stored key is missing')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})


test('listing new keys never decrypts and legacy unreadable keys do not hide healthy keys', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-secrets-'))
  const cipher = testCipher()
  const first = keyRef.parse(crypto.randomUUID())
  const broken = keyRef.parse(crypto.randomUUID())
  try {
    await writeFile(join(directory, 'secrets.json'), JSON.stringify({
      [first]: cipher.encrypt('legacy-1234').toString('base64'),
      [broken]: Buffer.from('unreadable').toString('base64'),
    }))
    let decryptions = 0
    const checkingCipher = { ...cipher, decrypt(data: Buffer) { decryptions++; return cipher.decrypt(data) } }
    const store = createSecretStore({ directory, cipher: checkingCipher })
    expect(await store.list()).toEqual([{ ref: first, lastFour: '1234' }, { ref: broken, lastFour: null }])
    expect(await store.list()).toHaveLength(2)
    expect(decryptions).toBe(2)
    await expect(store.read(broken)).rejects.toThrow('Stored key cannot be read. Add it again.')
    const added = await store.add('new-key-5678')
    const restarted = createSecretStore({ directory, cipher: { ...cipher, decrypt() { throw new Error('Unavailable') } } })
    expect(await restarted.list()).toEqual([{ ref: first, lastFour: '1234' }, { ref: broken, lastFour: null }, { ref: added, lastFour: '5678' }])
  } finally { await rm(directory, { recursive: true, force: true }) }
})
