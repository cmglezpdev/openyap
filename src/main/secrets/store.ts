import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { keyRef } from '../../shared/settings'
import type { KeyRef } from '../../shared/settings'
import { atomicWrite } from '../storage/atomic-write'

export type Cipher = { isAvailable(): boolean; encrypt(plain: string): Buffer; decrypt(data: Buffer): string }
export type SecretStore = ReturnType<typeof createSecretStore>
const entries = z.record(keyRef, z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/))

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
    add(key: string): Promise<KeyRef> {
      return serialize(async current => {
        if (!cipher.isAvailable()) throw new Error('Secure key storage is unavailable')
        const ref = keyRef.parse(crypto.randomUUID())
        let encrypted: string
        try {
          encrypted = cipher.encrypt(key).toString('base64')
        } catch {
          throw new Error('Could not encrypt key')
        }
        const next = { ...current, [ref]: encrypted }
        await atomicWrite(directory, 'secrets.json', JSON.stringify(next))
        Object.assign(current, next)
        return ref
      })
    },
    read(ref: KeyRef): Promise<string> {
      return serialize(async current => {
        const encrypted = current[ref]
        if (!encrypted) throw new Error('Stored key is missing')
        try {
          return cipher.decrypt(Buffer.from(encrypted, 'base64'))
        } catch {
          throw new Error('Could not decrypt key')
        }
      })
    },
    list(): Promise<{ ref: KeyRef; lastFour: string }[]> {
      return serialize(async current => {
        try {
          return Object.entries(current).map(([ref, encrypted]) => ({ ref: keyRef.parse(ref), lastFour: cipher.decrypt(Buffer.from(encrypted, 'base64')).slice(-4) }))
        } catch {
          throw new Error('Could not decrypt stored keys')
        }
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
