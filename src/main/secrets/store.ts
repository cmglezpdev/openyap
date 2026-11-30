import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { keyBinding, bindingFor, keyMatches } from '@shared/key-binding'
import type { KeyBinding, KeySource } from '@shared/key-binding'
import type { Settings } from '@shared/settings'
import { keyRef } from '@shared/settings'
import type { KeyRef } from '@shared/settings'
import { atomicWrite } from '@main/storage/atomic-write'

export type Cipher = {
  isAvailable(): boolean
  encrypt(plain: string): Buffer
  decrypt(data: Buffer): string
}

export type SecretStore = ReturnType<typeof createSecretStore>

const ciphertext = z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/)
const lastFour = z.string().length(4).nullable()
// Only `sealed` proves where a key may go. The binding beside it is for display.
const sealedEntry = z.object({ sealed: ciphertext, lastFour, binding: keyBinding }).strict()

const legacyEntry = z
  .object({ ciphertext, lastFour, binding: keyBinding.nullable().default(null) })
  .strict()

const entries = z.record(keyRef, z.union([ciphertext, sealedEntry, legacyEntry]))
const payload = z.object({ key: z.string(), binding: keyBinding }).strict()

function refuse(binding: KeyBinding | null): never {
  const owner =
    binding === null
      ? 'an unknown provider'
      : binding.provider === 'gateway'
        ? 'gateway'
        : binding.origin

  throw new Error(`This key was added for ${owner}. Add it again for this provider.`)
}

export function createSecretStore({ directory, cipher }: { directory: string; cipher: Cipher }) {
  const loaded = readFile(join(directory, 'secrets.json'), 'utf8')
    .then((contents) => entries.parse(JSON.parse(contents)))
    .catch((error: unknown) => {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
        return entries.parse({})

      throw new Error('Could not read encrypted keys')
    })

  let pending: Promise<unknown> = loaded.catch(() => {})

  function serialize<T>(operation: (current: z.infer<typeof entries>) => Promise<T>): Promise<T> {
    const result = pending.catch(() => {}).then(async () => operation(await loaded))

    pending = result

    return result
  }

  const seal = (key: string, binding: KeyBinding) => ({
    sealed: cipher.encrypt(JSON.stringify({ key, binding })).toString('base64'),
    lastFour: key.slice(-4),
    binding,
  })

  function unseal(data: string): { key: string; binding: KeyBinding | null } {
    const plain = cipher.decrypt(Buffer.from(data, 'base64'))

    try {
      return payload.parse(JSON.parse(plain))
    } catch {
      return { key: plain, binding: null }
    }
  }

  return {
    add(key: string, binding: KeyBinding): Promise<KeyRef> {
      return serialize(async (current) => {
        if (!cipher.isAvailable()) throw new Error('Secure key storage is unavailable')

        const ref = keyRef.parse(crypto.randomUUID())
        let entry: z.infer<typeof sealedEntry>

        try {
          entry = seal(key, binding)
        } catch {
          throw new Error('Could not encrypt key')
        }

        const next = { ...current, [ref]: entry }

        await atomicWrite(directory, 'secrets.json', JSON.stringify(next))
        Object.assign(current, next)

        return ref
      })
    },
    read(ref: KeyRef, source: KeySource): Promise<string> {
      return serialize(async (current) => {
        const entry = current[ref]

        if (!entry) throw new Error('Stored key is missing')

        const shown = typeof entry === 'string' ? null : entry.binding

        if (!keyMatches(shown, source)) refuse(shown)

        let opened: ReturnType<typeof unseal>

        try {
          opened = unseal(
            typeof entry === 'string' ? entry : 'sealed' in entry ? entry.sealed : entry.ciphertext,
          )
        } catch {
          throw new Error('Stored key cannot be read. Add it again.')
        }

        // Startup could not seal this key, so nothing proves its binding yet.
        if (!opened.binding)
          throw new Error(
            'OpenYap could not protect this key at startup. Restart OpenYap, or add the key again.',
          )
        if (!keyMatches(opened.binding, source)) refuse(opened.binding)

        return opened.key
      })
    },
    migrateBindings(models: Settings['models']): Promise<void> {
      return serialize(async (current) => {
        let migrated = false

        for (const [name, entry] of Object.entries(current)) {
          if (typeof entry !== 'string' && 'sealed' in entry) continue

          const ref = keyRef.parse(name)

          const legacy =
            typeof entry === 'string' ? { ciphertext: entry, lastFour: null, binding: null } : entry

          const config = [models.transcription, models.cleanup].find(
            (config) => config?.keyRef === ref,
          )

          const binding = legacy.binding ?? (config ? bindingFor(config) : null)

          if (!binding) continue

          try {
            const opened = unseal(legacy.ciphertext)

            // An entry sealed before keeps its own binding, so a file edited to look legacy cannot move the key.
            current[ref] = seal(opened.key, opened.binding ?? binding)
          } catch {
            // Unreadable keys remain replaceable.
            if (legacy.binding) continue

            current[ref] = { ...legacy, binding }
          }

          migrated = true
        }

        if (migrated) await atomicWrite(directory, 'secrets.json', JSON.stringify(current))
      })
    },
    list(): Promise<{ ref: KeyRef; lastFour: string | null; binding: KeyBinding | null }[]> {
      return serialize(async (current) => {
        let migrated = false

        const result = Object.entries(current).map(([ref, entry]) => {
          if (typeof entry !== 'string')
            return { ref: keyRef.parse(ref), lastFour: entry.lastFour, binding: entry.binding }

          let lastFour: string | null = null

          try {
            lastFour = cipher.decrypt(Buffer.from(entry, 'base64')).slice(-4)
          } catch {
            /* Keep unreadable entries replaceable. */
          }

          current[keyRef.parse(ref)] = { ciphertext: entry, lastFour, binding: null }
          migrated = true

          return { ref: keyRef.parse(ref), lastFour, binding: null }
        })

        if (migrated) await atomicWrite(directory, 'secrets.json', JSON.stringify(current))

        return result
      })
    },
    retain(refs: readonly KeyRef[]): Promise<void> {
      return serialize(async (current) => {
        const retained = new Set(refs)

        const next = Object.fromEntries(
          Object.entries(current).filter(([ref]) => retained.has(keyRef.parse(ref))),
        )

        await atomicWrite(directory, 'secrets.json', JSON.stringify(next))
        for (const ref of Object.keys(current))
          if (!(ref in next)) delete current[keyRef.parse(ref)]
      })
    },
  }
}
