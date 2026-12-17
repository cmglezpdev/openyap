import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { keyBinding, bindingFor, keyMatches } from '@shared/secrets/binding'
import type { KeyBinding } from '@shared/secrets/binding'
import type { ProviderSource } from '@shared/providers'
import type { Settings } from '@shared/settings'
import { keyLimits } from '@shared/secrets/limits'
import { keyEnd, keyEndOf, keyRef, keyName } from '@shared/secrets/schema'
import { baseUrl, providerInfo } from '@shared/providers'
import type { RequestOutput } from '@shared/app-ipc'
import type { KeyRef } from '@shared/secrets/schema'
import { atomicWrite } from '@main/storage/atomic-write'
import { keyErrors } from './errors'

export type Cipher = {
  isAvailable(): Promise<boolean>
  encrypt(plain: string): Promise<Buffer>
  decrypt(data: Buffer): Promise<string>
}

export type SecretStore = ReturnType<typeof createSecretStore>

const ciphertext = z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/)
// Only `sealed` proves where a key may go. The binding beside it is for display.
const metadata = z.object({ name: keyName, baseUrl, createdAt: z.iso.datetime().nullable() })

const sealedEntry = z
  .object({
    sealed: ciphertext,
    lastFour: keyEnd,
    binding: keyBinding,
    ...metadata.partial().shape,
  })
  .strict()

const legacyEntry = z
  .object({
    ciphertext,
    lastFour: keyEnd,
    binding: keyBinding.nullable().default(null),
    ...metadata.partial().shape,
  })
  .strict()

const entries = z.record(keyRef, z.union([ciphertext, sealedEntry, legacyEntry]))
const payload = z.object({ key: z.string(), binding: keyBinding }).strict()

export function createSecretStore({ directory, cipher }: { directory: string; cipher: Cipher }) {
  const loaded = readFile(join(directory, 'secrets.json'), 'utf8').then(
    async (contents) => {
      try {
        return entries.parse(JSON.parse(contents))
      } catch {
        // Copy the bytes that failed to parse and leave secrets.json in place until the next write.
        // Another instance then never loses a newer file, nor finds this one gone.
        const hash = createHash('sha256').update(contents).digest('hex').slice(0, 16)
        const backup = `secrets.invalid-${hash}.json`

        await writeFile(join(directory, backup), contents, { flag: 'wx', mode: 0o600 }).catch(
          (error: unknown) => {
            if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST'))
              throw keyErrors.fileUnreadable()
          },
        )

        console.warn(
          'Damaged secrets file set aside; saved keys must be added again. Backup:',
          backup,
        )

        return entries.parse({})
      }
    },
    (error: unknown) => {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
        return entries.parse({})

      throw keyErrors.fileUnreadable()
    },
  )

  let pending: Promise<unknown> = loaded.catch(() => {})

  function serialize<T>(operation: (current: z.infer<typeof entries>) => Promise<T>): Promise<T> {
    const result = pending.catch(() => {}).then(async () => operation(await loaded))

    pending = result

    return result
  }

  const seal = async (key: string, binding: KeyBinding) => ({
    sealed: (await cipher.encrypt(JSON.stringify({ key, binding }))).toString('base64'),
    lastFour: keyEndOf(key),
    binding,
  })

  async function unseal(data: string): Promise<{ key: string; binding: KeyBinding | null }> {
    const plain = await cipher.decrypt(Buffer.from(data, 'base64'))

    try {
      return payload.parse(JSON.parse(plain))
    } catch {
      return { key: plain, binding: null }
    }
  }

  const deleted = new Map<
    KeyRef,
    z.infer<typeof sealedEntry> | z.infer<typeof legacyEntry> | string
  >()

  const defaultName = (binding: KeyBinding | null): string =>
    binding === null
      ? 'Stored key'
      : binding.origin
        ? new URL(binding.origin).host
        : providerInfo[binding.provider].name

  const defaultBase = (binding: KeyBinding | null): string | null =>
    binding?.origin && binding.origin !== new URL(providerInfo[binding.provider].baseUrl).origin
      ? `${binding.origin}/v1`
      : null

  function available(current: z.infer<typeof entries>, name: string, except?: KeyRef): void {
    if (
      Object.entries(current).some(
        ([ref, entry]) =>
          ref !== except &&
          typeof entry !== 'string' &&
          entry.name?.toLowerCase() === name.toLowerCase(),
      )
    )
      throw keyErrors.nameTaken()
  }

  function unique(current: z.infer<typeof entries>, name: string): string {
    let result = name.slice(0, keyLimits.nameLength)

    for (
      let index = 2;
      Object.values(current).some(
        (entry) => typeof entry !== 'string' && entry.name?.toLowerCase() === result.toLowerCase(),
      );
      index++
    )
      result = `${name.slice(0, keyLimits.nameLength - 4)} ${index}`

    return result
  }

  return {
    add(
      key: string,
      binding: KeyBinding,
      details?: { name: string; baseUrl: string | null },
    ): Promise<KeyRef> {
      return serialize(async (current) => {
        if (!(await cipher.isAvailable())) throw keyErrors.storageUnavailable()

        const name = keyName.parse(details?.name ?? unique(current, defaultName(binding)))

        available(current, name)

        const ref = keyRef.parse(crypto.randomUUID())
        let entry: z.infer<typeof sealedEntry>

        try {
          entry = {
            ...(await seal(key, binding)),
            name,
            baseUrl: details
              ? (details.baseUrl?.trim().replace(/\/+$/, '') ?? null)
              : defaultBase(binding),
            createdAt: new Date().toISOString(),
          }
        } catch {
          throw keyErrors.notEncrypted()
        }

        const next = { ...current, [ref]: entry }

        await atomicWrite(directory, 'secrets.json', JSON.stringify(next))
        Object.assign(current, next)

        return ref
      })
    },
    read(ref: KeyRef, source: ProviderSource): Promise<string> {
      return serialize(async (current) => {
        const entry = current[ref]

        if (!entry) throw keyErrors.missing()

        const shown = typeof entry === 'string' ? null : entry.binding

        if (!keyMatches(shown, source)) throw keyErrors.boundElsewhere(shown)

        let opened: Awaited<ReturnType<typeof unseal>>

        try {
          opened = await unseal(
            typeof entry === 'string' ? entry : 'sealed' in entry ? entry.sealed : entry.ciphertext,
          )
        } catch {
          throw keyErrors.unreadable()
        }

        // Startup could not seal this key, so nothing proves its binding yet.
        if (!opened.binding) throw keyErrors.unprotected()
        if (!keyMatches(opened.binding, source)) throw keyErrors.boundElsewhere(opened.binding)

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
            const opened = await unseal(legacy.ciphertext)

            // An entry sealed before keeps its own binding, so a file edited to look legacy cannot move the key.
            current[ref] = {
              ...metadata.partial().parse(legacy),
              ...(await seal(opened.key, opened.binding ?? binding)),
            }
          } catch {
            // Unreadable keys remain replaceable.
            if (legacy.binding) continue

            current[ref] = { ...legacy, binding }
          }

          migrated = true
        }

        for (const [id, original] of Object.entries(current)) {
          const ref = keyRef.parse(id)
          let entry = original

          if (typeof entry === 'string') {
            let suffix: string | null = null

            try {
              suffix = keyEndOf((await unseal(entry)).key)
            } catch {
              /* Keep unreadable keys visible. */
            }

            entry = { ciphertext: entry, lastFour: suffix, binding: null }
          }
          if (
            entry.name !== undefined &&
            entry.baseUrl !== undefined &&
            entry.createdAt !== undefined
          )
            continue

          const config = Object.values(models).find((config) => config?.keyRef === ref)

          current[ref] = {
            ...entry,
            name: entry.name ?? unique(current, defaultName(entry.binding)),
            baseUrl:
              entry.baseUrl === undefined
                ? config && keyMatches(entry.binding, config)
                  ? (config.baseUrl?.trim().replace(/\/+$/, '') ?? null)
                  : defaultBase(entry.binding)
                : entry.baseUrl,
            createdAt: entry.createdAt ?? null,
          }

          migrated = true
        }

        if (migrated) await atomicWrite(directory, 'secrets.json', JSON.stringify(current))
      })
    },
    async list(): Promise<RequestOutput<'addKey'>[]> {
      await this.migrateBindings({ transcription: null, cleanup: null })

      return serialize(async (current) =>
        Object.entries(current).map(([ref, entry]) => {
          if (typeof entry === 'string') throw keyErrors.metadataMissing()

          return {
            ref: keyRef.parse(ref),
            ...metadata.parse(entry),
            lastFour: entry.lastFour,
            binding: entry.binding,
          }
        }),
      )
    },
    rename(ref: KeyRef, name: string): Promise<void> {
      return serialize(async (current) => {
        const entry = current[ref]

        if (!entry || typeof entry === 'string') throw keyErrors.missing()

        const parsed = keyName.parse(name)

        available(current, parsed, ref)

        const next = { ...current, [ref]: { ...entry, name: parsed } }

        await atomicWrite(directory, 'secrets.json', JSON.stringify(next))
        Object.assign(current, next)
      })
    },
    replace(ref: KeyRef, key: string): Promise<void> {
      return serialize(async (current) => {
        const entry = current[ref]

        if (!entry || typeof entry === 'string') throw keyErrors.missing()
        if (!(await cipher.isAvailable())) throw keyErrors.storageUnavailable()

        // Read the sealed binding, never trust the editable display binding for replacement.
        let binding: KeyBinding | null

        try {
          binding = (await unseal('sealed' in entry ? entry.sealed : entry.ciphertext)).binding
        } catch {
          throw keyErrors.unreplaceable()
        }

        if (!binding) throw keyErrors.boundElsewhere(null)

        let sealed: Awaited<ReturnType<typeof seal>>

        try {
          sealed = await seal(key, binding)
        } catch {
          throw keyErrors.notEncrypted()
        }

        const next = { ...current, [ref]: { ...metadata.parse(entry), ...sealed } }

        await atomicWrite(directory, 'secrets.json', JSON.stringify(next))
        Object.assign(current, next)
      })
    },
    delete(ref: KeyRef): Promise<void> {
      return serialize(async (current) => {
        const entry = current[ref]

        if (!entry) throw keyErrors.missing()

        const next = { ...current }

        delete next[ref]
        await atomicWrite(directory, 'secrets.json', JSON.stringify(next))
        deleted.set(ref, entry)
        delete current[ref]
      })
    },
    restore(ref: KeyRef): Promise<void> {
      return serialize(async (current) => {
        if (current[ref]) return

        const entry = deleted.get(ref)

        if (!entry) throw keyErrors.notRestorable()
        if (typeof entry !== 'string' && entry.name) available(current, entry.name, ref)

        const next = { ...current, [ref]: entry }

        await atomicWrite(directory, 'secrets.json', JSON.stringify(next))
        Object.assign(current, next)
        deleted.delete(ref)
      })
    },
  }
}
