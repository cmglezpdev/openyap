import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { keyBinding, bindingFor, keyMatches } from '../../shared/key-binding'
import type { KeyBinding, KeySource } from '../../shared/key-binding'
import type { Settings } from '../../shared/settings'
import { keyRef } from '../../shared/settings'
import type { KeyRef } from '../../shared/settings'
import { atomicWrite } from '../storage/atomic-write'

export type Cipher = { isAvailable(): boolean; encrypt(plain: string): Buffer; decrypt(data: Buffer): string }
export type SecretStore = ReturnType<typeof createSecretStore>
const ciphertext = z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/)
const entries = z.record(keyRef, z.union([ciphertext, z.object({ ciphertext, lastFour: z.string().length(4).nullable(), binding: keyBinding.nullable().default(null) }).strict()]))

export function createSecretStore({ directory, cipher }: { directory: string; cipher: Cipher }) {
  const loaded = readFile(join(directory, 'secrets.json'), 'utf8').then(contents => entries.parse(JSON.parse(contents))).catch((error: unknown) => {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return entries.parse({})
    throw new Error('Could not read encrypted keys')
  })
  let pending: Promise<unknown> = loaded.catch(() => {})
  function serialize<T>(operation: (current: z.infer<typeof entries>) => Promise<T>): Promise<T> {
    const result = pending.catch(() => {}).then(async () => operation(await loaded))
    pending = result
    return result
  }
  return {
    add(key: string, binding: KeyBinding): Promise<KeyRef> {
      return serialize(async current => {
        if (!cipher.isAvailable()) throw new Error('Secure key storage is unavailable')
        const ref = keyRef.parse(crypto.randomUUID())
        let encrypted: string
        try {
          encrypted = cipher.encrypt(key).toString('base64')
        } catch {
          throw new Error('Could not encrypt key')
        }
        const next = { ...current, [ref]: { ciphertext: encrypted, lastFour: key.slice(-4), binding } }
        await atomicWrite(directory, 'secrets.json', JSON.stringify(next))
        Object.assign(current, next)
        return ref
      })
    },
    read(ref: KeyRef, source: KeySource): Promise<string> {
      return serialize(async current => {
        const encrypted = current[ref]
        if (!encrypted) throw new Error('Stored key is missing')
        const binding = typeof encrypted === 'string' ? null : encrypted.binding
        if (!keyMatches(binding, source)) {
          const owner = binding === null ? 'an unknown provider' : binding.provider === 'gateway' ? 'gateway' : binding.origin
          throw new Error(`This key was added for ${owner}. Add it again for this provider.`)
        }
        try {
          return cipher.decrypt(Buffer.from(typeof encrypted === 'string' ? encrypted : encrypted.ciphertext, 'base64'))
        } catch {
          throw new Error('Stored key cannot be read. Add it again.')
        }
      })
    },
    migrateBindings(models: Settings['models']): Promise<void> {
      return serialize(async current => {
        const next = structuredClone(current)
        let migrated = false
        for (const config of [models.transcription, models.cleanup]) {
          if (!config) continue
          const entry = next[config.keyRef]
          if (!entry || (typeof entry !== 'string' && entry.binding)) continue
          migrated = true
          if (typeof entry === 'string') {
            let lastFour: string | null = null
            try { lastFour = cipher.decrypt(Buffer.from(entry, 'base64')).slice(-4) } catch { /* Unreadable keys remain replaceable. */ }
            next[config.keyRef] = { ciphertext: entry, lastFour, binding: bindingFor(config) }
          } else entry.binding = bindingFor(config)
        }
        if (!migrated) return
        await atomicWrite(directory, 'secrets.json', JSON.stringify(next))
        Object.assign(current, next)
      })
    },
    list(): Promise<{ ref: KeyRef; lastFour: string | null; binding: KeyBinding | null }[]> {
      return serialize(async current => {
        let migrated = false
        const result = Object.entries(current).map(([ref, entry]) => {
          if (typeof entry !== 'string') return { ref: keyRef.parse(ref), lastFour: entry.lastFour, binding: entry.binding }
          let lastFour: string | null = null
          try { lastFour = cipher.decrypt(Buffer.from(entry, 'base64')).slice(-4) } catch { /* Keep unreadable entries replaceable. */ }
          current[keyRef.parse(ref)] = { ciphertext: entry, lastFour, binding: null }
          migrated = true
          return { ref: keyRef.parse(ref), lastFour, binding: null }
        })
        if (migrated) await atomicWrite(directory, 'secrets.json', JSON.stringify(current))
        return result
      })
    },
    retain(refs: readonly KeyRef[]): Promise<void> {
      return serialize(async current => {
        const retained = new Set(refs)
        const next = Object.fromEntries(Object.entries(current).filter(([ref]) => retained.has(keyRef.parse(ref))))
        await atomicWrite(directory, 'secrets.json', JSON.stringify(next))
        for (const ref of Object.keys(current)) if (!(ref in next)) delete current[keyRef.parse(ref)]
      })
    },
  }
}
