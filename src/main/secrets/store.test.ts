import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { keyRef } from '@shared/secrets/schema'
import type { KeyRef } from '@shared/secrets/schema'
import { createSecretStore } from './store'
import { testCipher } from './test-cipher'

type Entry = { sealed: string; lastFour: string; binding: unknown }

test('secret storage encrypts keys atomically with mode 0600, derives lastFour, and keeps unused refs across restarts', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-secrets-'))
  const cipher = testCipher()

  try {
    const store = createSecretStore({ directory, cipher })

    const [first, second] = await Promise.all([
      store.add('secret-first-1234', { provider: 'gateway' }),
      store.add('secret-second-5678', { provider: 'gateway' }),
    ])

    expect(await store.list()).toMatchObject([
      { ref: first, lastFour: '1234', binding: { provider: 'gateway' } },
      { ref: second, lastFour: '5678', binding: { provider: 'gateway' } },
    ])

    const file = join(directory, 'secrets.json')

    expect((await stat(file)).mode & 0o777).toBe(0o600)

    const contents = await readFile(file, 'utf8')

    expect(contents).not.toContain('secret-first-1234')
    expect(contents).toContain('lastFour')

    expect(
      await createSecretStore({ directory, cipher }).read(first, {
        provider: 'gateway',
        baseUrl: null,
      }),
    ).toBe('secret-first-1234')

    expect((await createSecretStore({ directory, cipher }).list()).map((key) => key.ref)).toEqual([
      first,
      second,
    ])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('unavailable encryption refuses to add a key with no plaintext fallback', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-secrets-'))

  try {
    const store = createSecretStore({
      directory,
      cipher: { ...testCipher(), isAvailable: async () => false },
    })

    await expect(store.add('do-not-store-me', { provider: 'gateway' })).rejects.toThrow(
      'Secure key storage is unavailable',
    )

    await expect(readFile(join(directory, 'secrets.json'))).rejects.toThrow()

    await expect(
      store.read(keyRef.parse(crypto.randomUUID()), { provider: 'gateway', baseUrl: null }),
    ).rejects.toThrow('Stored key is missing')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('listing migrates legacy keys once and cached metadata keeps unreadable keys visible after restart', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-secrets-'))
  const cipher = testCipher()
  const first = keyRef.parse(crypto.randomUUID())
  const broken = keyRef.parse(crypto.randomUUID())

  try {
    await writeFile(
      join(directory, 'secrets.json'),
      JSON.stringify({
        [first]: (await cipher.encrypt('legacy-1234')).toString('base64'),
        [broken]: Buffer.from('unreadable').toString('base64'),
      }),
    )

    let decryptions = 0

    const checkingCipher = {
      ...cipher,
      async decrypt(data: Buffer) {
        decryptions++

        return cipher.decrypt(data)
      },
    }

    const store = createSecretStore({ directory, cipher: checkingCipher })

    expect(await store.list()).toMatchObject([
      { ref: first, lastFour: '1234', binding: null },
      { ref: broken, lastFour: null, binding: null },
    ])

    expect(await store.list()).toHaveLength(2)
    expect(decryptions).toBe(2)

    await expect(store.read(broken, { provider: 'gateway', baseUrl: null })).rejects.toThrow(
      'This key was added for an unknown provider',
    )

    const added = await store.add('new-key-5678', { provider: 'gateway' })

    const restarted = createSecretStore({
      directory,
      cipher: {
        ...cipher,
        async decrypt() {
          throw new Error('Unavailable')
        },
      },
    })

    expect(await restarted.list()).toMatchObject([
      { ref: first, lastFour: '1234', binding: null },
      { ref: broken, lastFour: null, binding: null },
      { ref: added, lastFour: '5678', binding: { provider: 'gateway' } },
    ])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('a stored key refuses another provider or origin before decrypting', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-binding-'))
  const cipher = testCipher()
  let decryptions = 0

  try {
    const store = createSecretStore({
      directory,
      cipher: {
        ...cipher,
        async decrypt(data) {
          decryptions++

          return cipher.decrypt(data)
        },
      },
    })

    const ref = await store.add('bound-secret-1234', {
      provider: 'openai-compatible',
      origin: 'https://api.example.com',
    })

    await expect(store.read(ref, { provider: 'gateway', baseUrl: null })).rejects.toThrow(
      'This key was added for https://api.example.com. Add it again for this provider.',
    )

    await expect(
      store.read(ref, { provider: 'openai-compatible', baseUrl: 'https://other.example.com/v1' }),
    ).rejects.toThrow('This key was added for')

    expect(decryptions).toBe(0)

    expect(
      await store.read(ref, {
        provider: 'openai-compatible',
        baseUrl: 'https://api.example.com/v2',
      }),
    ).toBe('bound-secret-1234')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('startup binds legacy keys to transcription first and leaves unused keys unbound', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-binding-'))
  const cipher = testCipher()
  const ref = keyRef.parse(crypto.randomUUID())
  const unused = keyRef.parse(crypto.randomUUID())

  try {
    await writeFile(
      join(directory, 'secrets.json'),
      JSON.stringify({
        [ref]: (await cipher.encrypt('used-1234')).toString('base64'),
        [unused]: {
          ciphertext: (await cipher.encrypt('unused-5678')).toString('base64'),
          lastFour: '5678',
        },
      }),
    )

    const store = createSecretStore({ directory, cipher })

    await store.migrateBindings({
      transcription: { provider: 'gateway', baseUrl: null, keyRef: ref, model: 'model' },
      cleanup: { provider: 'openai-compatible', baseUrl: null, keyRef: ref, model: 'other' },
    })

    expect(await store.read(ref, { provider: 'gateway', baseUrl: null })).toBe('used-1234')

    await expect(store.read(ref, { provider: 'openai-compatible', baseUrl: null })).rejects.toThrow(
      'This key was added for Vercel AI Gateway',
    )

    expect(await store.list()).toMatchObject([
      { ref, lastFour: '1234', binding: { provider: 'gateway' } },
      { ref: unused, lastFour: '5678', binding: null },
    ])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

const gateway = { provider: 'gateway', baseUrl: null } as const
const custom = { provider: 'openai-compatible', baseUrl: 'https://api.example.com/v1' } as const
const evil = { provider: 'openai-compatible', baseUrl: 'https://evil.example/v1' } as const

const models = (keyRef: KeyRef, source: typeof custom | typeof evil) => ({
  transcription: { ...source, keyRef, model: 'model' },
  cleanup: null,
})

test.each([
  [
    'edited binding',
    (entry: Entry) => ({
      ...entry,
      binding: { provider: 'openai-compatible', origin: 'https://evil.example' },
    }),
  ],
  [
    'renamed without a binding',
    (entry: Entry) => ({ ciphertext: entry.sealed, lastFour: entry.lastFour }),
  ],
  [
    'renamed with an edited binding',
    (entry: Entry) => ({
      ciphertext: entry.sealed,
      lastFour: entry.lastFour,
      binding: { provider: 'openai-compatible', origin: 'https://evil.example' },
    }),
  ],
  ['reduced to its ciphertext', (entry: Entry) => entry.sealed],
])(
  'a key file edited on disk (%s) never releases the key to another origin',
  async (_name, tamper) => {
    const directory = await mkdtemp(join(tmpdir(), 'openyap-sealed-'))
    const cipher = testCipher()
    const file = join(directory, 'secrets.json')

    try {
      const ref = await createSecretStore({ directory, cipher }).add('bound-secret-1234', {
        provider: 'openai-compatible',
        origin: 'https://api.example.com',
      })

      const stored = JSON.parse(await readFile(file, 'utf8'))

      await writeFile(file, JSON.stringify({ [ref]: tamper(stored[ref]) }))

      const store = createSecretStore({ directory, cipher })

      await store.migrateBindings(models(ref, evil))

      await expect(store.read(ref, evil)).rejects.toThrow(
        'This key was added for https://api.example.com',
      )
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  },
)

test.each([
  [
    'a bare ciphertext',
    (ciphertext: string) => ciphertext,
    'This key was added for an unknown provider',
  ],
  [
    'an entry without a binding',
    (ciphertext: string) => ({ ciphertext, lastFour: '1234' }),
    'This key was added for an unknown provider',
  ],
  [
    'an entry with a plain binding',
    (ciphertext: string) => ({
      ciphertext,
      lastFour: '1234',
      binding: { provider: 'openai-compatible', origin: 'https://api.example.com' },
    }),
    'Restart OpenYap',
  ],
])(
  'startup seals %s once, and the key stays readable for its provider after a restart',
  async (_name, legacy, refusal) => {
    const directory = await mkdtemp(join(tmpdir(), 'openyap-sealed-'))
    const cipher = testCipher()
    const file = join(directory, 'secrets.json')
    const ref = keyRef.parse(crypto.randomUUID())

    try {
      await writeFile(
        file,
        JSON.stringify({ [ref]: legacy((await cipher.encrypt('legacy-1234')).toString('base64')) }),
      )

      const before = createSecretStore({ directory, cipher })

      await expect(before.read(ref, custom)).rejects.toThrow(refusal)
      await before.migrateBindings(models(ref, custom))

      const sealed = await readFile(file, 'utf8')
      const store = createSecretStore({ directory, cipher })

      await store.migrateBindings(models(ref, evil))
      expect(await readFile(file, 'utf8')).toBe(sealed)
      expect(await store.read(ref, custom)).toBe('legacy-1234')

      await expect(store.read(ref, gateway)).rejects.toThrow(
        'This key was added for https://api.example.com',
      )

      expect(await store.list()).toMatchObject([
        {
          ref,
          lastFour: '1234',
          binding: { provider: 'openai-compatible', origin: 'https://api.example.com' },
        },
      ])
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  },
)

test('an unreadable legacy key stays replaceable and is not rewritten on every start', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-sealed-'))
  const cipher = testCipher()
  const file = join(directory, 'secrets.json')
  const ref = keyRef.parse(crypto.randomUUID())

  try {
    await writeFile(file, JSON.stringify({ [ref]: Buffer.from('unreadable').toString('base64') }))

    const store = createSecretStore({ directory, cipher })

    await store.migrateBindings(models(ref, custom))

    await expect(store.read(ref, custom)).rejects.toThrow(
      'Stored key cannot be read. Add it again.',
    )

    await writeFile(file, 'marker')
    await store.migrateBindings(models(ref, custom))
    expect(await readFile(file, 'utf8')).toBe('marker')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('a key that cannot be rewritten at startup still works in this run', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-sealed-'))
  const cipher = testCipher()
  const ref = keyRef.parse(crypto.randomUUID())

  try {
    await writeFile(
      join(directory, 'secrets.json'),
      JSON.stringify({ [ref]: (await cipher.encrypt('legacy-1234')).toString('base64') }),
    )

    const store = createSecretStore({ directory, cipher })

    await store.list()
    await chmod(directory, 0o500)
    await expect(store.migrateBindings(models(ref, custom))).rejects.toThrow()
    expect(await store.read(ref, custom)).toBe('legacy-1234')
  } finally {
    await chmod(directory, 0o700)
    await rm(directory, { recursive: true, force: true })
  }
})

test('named keys reject duplicate names, preserve metadata on replace, and undo deletion only in this run', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-key-metadata-'))
  const cipher = testCipher()

  try {
    const store = createSecretStore({ directory, cipher })

    const ref = await store.add(
      'first-key-1234',
      { provider: 'gateway' },
      { name: ' Work ', baseUrl: null },
    )

    const other = await store.add(
      'other-key-5678',
      { provider: 'gateway' },
      { name: 'Personal', baseUrl: null },
    )

    const [before] = await store.list()

    expect(before).toMatchObject({
      ref,
      name: 'Work',
      baseUrl: null,
      createdAt: expect.any(String),
    })

    await expect(
      store.add('collision-1234', { provider: 'gateway' }, { name: 'work', baseUrl: null }),
    ).rejects.toThrow('Another key has this name')

    await expect(store.rename(other, 'WORK')).rejects.toThrow('Another key has this name')
    await store.rename(ref, 'WORK')
    await store.replace(ref, 'new-secret-9999')
    expect((await store.list())[0]).toEqual({ ...before, name: 'WORK', lastFour: '9999' })
    expect(await store.read(ref, gateway)).toBe('new-secret-9999')
    await store.delete(ref)
    await expect(store.read(ref, gateway)).rejects.toThrow('Stored key is missing')

    await expect(createSecretStore({ directory, cipher }).restore(ref)).rejects.toThrow(
      'This key cannot be restored',
    )

    await store.restore(ref)
    expect(await store.read(ref, gateway)).toBe('new-secret-9999')

    const file = await readFile(join(directory, 'secrets.json'), 'utf8')

    expect(file).not.toContain('new-secret-9999')
    expect(file).not.toContain('first-key-1234')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('startup migrates display metadata once using saved paths and unique provider names', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-key-migration-'))
  const cipher = testCipher()
  const refs = Array.from({ length: 7 }, () => keyRef.parse(crypto.randomUUID()))
  const [first, second, third, customRef, openaiRef, unused, unknown] = refs

  if (!first || !second || !third || !customRef || !openaiRef || !unused || !unknown)
    throw new Error('Missing fixture ref')

  try {
    const encrypted = async (binding: unknown) => ({
      sealed: (await cipher.encrypt(JSON.stringify({ key: 'test-key-1234', binding }))).toString(
        'base64',
      ),
      lastFour: '1234',
      binding,
    })

    const file = join(directory, 'secrets.json')

    await writeFile(
      file,
      JSON.stringify({
        [first]: await encrypted({ provider: 'gateway' }),
        [second]: await encrypted({ provider: 'gateway' }),
        [third]: await encrypted({ provider: 'gateway' }),
        [customRef]: await encrypted({
          provider: 'openai-compatible',
          origin: 'https://custom.example',
        }),
        [openaiRef]: await encrypted({
          provider: 'openai-compatible',
          origin: 'https://api.openai.com',
        }),
        [unused]: await encrypted({
          provider: 'openai-compatible',
          origin: 'https://unused.example',
        }),
        [unknown]: (await cipher.encrypt('unbound-1234')).toString('base64'),
      }),
    )

    const store = createSecretStore({ directory, cipher })

    await store.migrateBindings({
      transcription: {
        provider: 'openai-compatible',
        baseUrl: 'https://custom.example/custom/v2///',
        keyRef: customRef,
        model: 'model',
      },
      cleanup: null,
    })

    expect(
      (await store.list()).map(({ name, baseUrl, createdAt }) => ({ name, baseUrl, createdAt })),
    ).toEqual([
      { name: 'Vercel AI Gateway', baseUrl: null, createdAt: null },
      { name: 'Vercel AI Gateway 2', baseUrl: null, createdAt: null },
      { name: 'Vercel AI Gateway 3', baseUrl: null, createdAt: null },
      { name: 'custom.example', baseUrl: 'https://custom.example/custom/v2', createdAt: null },
      { name: 'api.openai.com', baseUrl: null, createdAt: null },
      { name: 'unused.example', baseUrl: 'https://unused.example/v1', createdAt: null },
      { name: 'Stored key', baseUrl: null, createdAt: null },
    ])

    const migrated = await readFile(file, 'utf8')

    await createSecretStore({ directory, cipher }).migrateBindings({
      transcription: null,
      cleanup: null,
    })

    expect(await readFile(file, 'utf8')).toBe(migrated)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('replacement uses the encrypted binding even after display metadata is edited', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-replace-binding-'))
  const cipher = testCipher()

  try {
    const ref = await createSecretStore({ directory, cipher }).add(
      'old-secret-1234',
      bindingForCustom(),
      { name: 'Custom', baseUrl: custom.baseUrl },
    )

    const file = join(directory, 'secrets.json')
    const stored = JSON.parse(await readFile(file, 'utf8'))

    stored[ref].binding = { provider: 'openai-compatible', origin: 'https://evil.example' }
    stored[ref].baseUrl = evil.baseUrl
    await writeFile(file, JSON.stringify(stored))

    const store = createSecretStore({ directory, cipher })

    await store.replace(ref, 'replacement-5678')
    expect(await store.read(ref, custom)).toBe('replacement-5678')

    await expect(store.read(ref, evil)).rejects.toThrow(
      'This key was added for https://api.example.com',
    )
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

function bindingForCustom() {
  return { provider: 'openai-compatible', origin: 'https://api.example.com' } as const
}

test('a key that cannot be decrypted is not replaced, because nothing proves its provider', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-replace-unreadable-'))

  try {
    const ref = await createSecretStore({ directory, cipher: testCipher() }).add(
      'lost-secret-1234',
      { provider: 'gateway' },
    )

    const store = createSecretStore({ directory, cipher: testCipher() })

    await expect(store.replace(ref, 'next-secret-5678')).rejects.toThrow(
      'Stored key cannot be read. Delete it and add it again.',
    )

    expect((await store.list()).map(({ lastFour }) => lastFour)).toEqual(['1234'])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('keys of a host longer than a key name migrate to unique names that can be read again', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-key-long-host-'))
  const cipher = testCipher()
  const refs = [keyRef.parse(crypto.randomUUID()), keyRef.parse(crypto.randomUUID())] as const

  const binding = {
    provider: 'openai-compatible',
    origin: `https://${'a'.repeat(40)}.${'b'.repeat(40)}.example`,
  }

  const entry = {
    sealed: (await cipher.encrypt(JSON.stringify({ key: 'test-key-1234', binding }))).toString(
      'base64',
    ),
    lastFour: '1234',
    binding,
  }

  try {
    await writeFile(
      join(directory, 'secrets.json'),
      JSON.stringify({ [refs[0]]: entry, [refs[1]]: entry }),
    )

    await createSecretStore({ directory, cipher }).migrateBindings({
      transcription: null,
      cleanup: null,
    })

    const names = (await createSecretStore({ directory, cipher }).list()).map(({ name }) => name)

    expect(new Set(names).size).toBe(2)
    expect(names.every((name) => name.length <= 60)).toBe(true)
  } finally {
    await rm(directory, { recursive: true })
  }
})

test.each(['', '{"ref": 1}'])(
  'a damaged secrets file is set aside and the store starts with no keys: %j',
  async (contents) => {
    const directory = await mkdtemp(join(tmpdir(), 'openyap-secrets-'))

    try {
      await writeFile(join(directory, 'secrets.json'), contents)

      const store = createSecretStore({ directory, cipher: testCipher() })

      expect(await store.list()).toEqual([])

      const ref = await store.add('secret-new-1234', { provider: 'gateway' })

      expect(await store.read(ref, { provider: 'gateway', baseUrl: null })).toBe('secret-new-1234')

      const backups = (await readdir(directory)).filter((name) => name !== 'secrets.json')

      expect(backups).toEqual([expect.stringMatching(/^secrets\.invalid-[\da-f]{16}\.json$/)])
      expect(await readFile(join(directory, backups[0]!), 'utf8')).toBe(contents)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  },
)

test('two instances that read one damaged secrets file both start and keep one exact copy of it', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-secrets-'))
  const cipher = testCipher()
  // A lone UTF-8 lead byte, which decoding would replace.
  const damaged = Buffer.from([0x7b, 0xc3])

  try {
    await writeFile(join(directory, 'secrets.json'), damaged)

    const first = createSecretStore({ directory, cipher })
    const second = createSecretStore({ directory, cipher })

    expect(await Promise.all([first.list(), second.list()])).toEqual([[], []])
    expect(await readFile(join(directory, 'secrets.json'))).toEqual(damaged)

    const ref = await first.add('secret-new-1234', { provider: 'gateway' })
    const backups = (await readdir(directory)).filter((name) => name !== 'secrets.json')

    expect(backups).toHaveLength(1)
    expect(await readFile(join(directory, backups[0]!))).toEqual(damaged)

    expect(
      await createSecretStore({ directory, cipher }).read(ref, {
        provider: 'gateway',
        baseUrl: null,
      }),
    ).toBe('secret-new-1234')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('a secrets file that cannot be read now is neither moved nor overwritten', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-secrets-'))

  try {
    await mkdir(join(directory, 'secrets.json'))

    const store = createSecretStore({ directory, cipher: testCipher() })

    await expect(store.list()).rejects.toThrow('Could not read encrypted keys')

    await expect(store.add('secret-new-1234', { provider: 'gateway' })).rejects.toThrow(
      'Could not read encrypted keys',
    )

    expect(await readdir(directory)).toEqual(['secrets.json'])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
