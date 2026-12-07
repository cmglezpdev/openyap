import { useMemo, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import type { ExternalToast } from 'sonner'
import type { SettingsView } from '@shared/app-ipc'
import type { KeyRef, ModelConfig, ModelRole } from '@shared/settings'
import { Logo } from '@/components/logo'
import { useSettings } from '@/settings/settings-context'
import { unlisted } from './catalog'
import type { CatalogModel } from './catalog'
import { providerOfKey, readable, sameServer, sourceOf } from './keys'
import type { Key } from './keys'
import { modelRoles, roles } from './roles'
import type { ListSource } from './use-model-list'

type RoleState = {
  /** A choice that main has not answered yet. */
  saving: { config: ModelConfig | null } | null
  /** A chosen key that has no model yet. The saved model stays in use until it has one. */
  keyRef: KeyRef | null
  /** A model that was chosen before there was a key for it. */
  wanted: CatalogModel | null
  /** The last model that was used with each key. */
  last: Readonly<Record<KeyRef, string>>
}

const initial: RoleState = { saving: null, keyRef: null, wanted: null, last: {} }
let states: Record<ModelRole, RoleState> = { transcription: initial, cleanup: initial }
const listeners = new Set<() => void>()

function update(role: ModelRole, patch: Partial<RoleState>) {
  states = { ...states, [role]: { ...states[role], ...patch } }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)

  return () => {
    listeners.delete(listener)
  }
}

function configFor(key: Key, model: string): ModelConfig | null {
  const source = sourceOf(key)

  if (!source) return null

  return source.provider === 'openai-compatible'
    ? { provider: 'openai-compatible', baseUrl: source.baseUrl, keyRef: key.ref, model }
    : { provider: source.provider, baseUrl: null, keyRef: key.ref, model }
}

let lastMessage: string | number | undefined

/** Tells the last choice, in place of the one before. */
function tell(text: string, options: ExternalToast) {
  if (lastMessage !== undefined) toast.dismiss(lastMessage)

  lastMessage = toast(text, options)
}

/** The model and the key of a role, and the ways to change them. Every change saves at once. */
export function useRole(role: ModelRole, settings: SettingsView) {
  const { save } = useSettings()
  const all = useSyncExternalStore(subscribe, () => states)
  const { saving, keyRef, wanted } = all[role]
  const { keys } = settings
  const config = saving ? saving.config : settings.models[role]
  const { name } = roles[role]

  const otherRef = modelRoles
    .map((other) => settings.models[other]?.keyRef)
    .find((ref) => ref !== undefined)

  const configKey = config && keys.find((key) => key.ref === config.keyRef)

  const pendingKey = keys.find(
    (key) => key.ref === keyRef && key.ref !== config?.keyRef && readable(key),
  )

  const key =
    pendingKey ??
    configKey ??
    (config
      ? null
      : (keys.find((item) => item.ref === otherRef && readable(item)) ?? keys.find(readable))) ??
    null

  const source = useMemo<ListSource>(() => {
    const from = key && key !== pendingKey && config ? config : key && sourceOf(key)

    return {
      provider: from?.provider ?? config?.provider ?? 'gateway',
      baseUrl: from ? from.baseUrl : (config?.baseUrl ?? null),
      key,
    }
  }, [key, pendingKey, config])

  async function write(next: ModelConfig | null): Promise<boolean> {
    const before = states[role]
    const mine = { config: next }

    if (config) update(role, { last: { ...before.last, [config.keyRef]: config.model } })

    update(role, { saving: mine, keyRef: next ? null : (config?.keyRef ?? null), wanted: null })

    const reply = await save(
      () => window.openyapApp.saveModelConfig({ role, config: next }),
      'Could not save the model',
    )

    if (states[role].saving === mine)
      update(role, {
        saving: null,
        ...(reply.ok ? {} : { keyRef: before.keyRef, wanted: before.wanted }),
      })

    if (!reply.ok) toast.error(reply.error)

    return reply.ok
  }

  function undo(before: ModelConfig | null, beforeKey: KeyRef | null = null) {
    return {
      action: {
        label: 'Undo',
        onClick: () => {
          void write(before).then((ok) => {
            if (ok && beforeKey) update(role, { keyRef: beforeKey })
          })
        },
      },
    }
  }

  async function apply(next: ModelConfig, text: string, logo: string) {
    if (await write(next))
      toast(text, {
        icon: <Logo id={logo} />,
        ...undo(config, pendingKey?.ref),
      })
  }

  async function choose(model: CatalogModel, withKey: Key | null = key): Promise<void> {
    const next = withKey && configFor(withKey, model.id)

    if (!next) return

    if (config?.model === model.id && config.keyRef === next.keyRef) return

    await apply(next, `${name} uses ${model.label}`, model.by.id)
  }

  return {
    role,
    config,
    key,
    /** A change is still being saved, so `config` is not yet what a dictation uses. */
    saving: Boolean(saving),
    /** The key has no model yet, so the saved model and its key stay in use. */
    pending: Boolean(config && pendingKey),
    /** The key of the saved model. */
    configKey: configKey ?? null,
    wanted,
    source,
    /** False when a key is needed first. */
    choose(model: CatalogModel): boolean {
      if (!key || !sourceOf(key)) {
        update(role, { wanted: model })

        return false
      }

      void choose(model)

      return true
    },
    forgetWanted() {
      if (wanted) update(role, { wanted: null })
    },
    /**
     * Keys of one server share the model. Another server starts from the last model used with it.
     * False when the key still needs a model.
     */
    async chooseKey(next: Key): Promise<boolean> {
      const to = sourceOf(next)

      if (!to) return false

      if (wanted && sameServer(source, to)) {
        await choose(wanted, next)

        return true
      }

      if (config?.keyRef === next.ref) {
        update(role, { keyRef: null })

        return true
      }

      const last = config && sameServer(config, to) ? config.model : states[role].last[next.ref]
      const moved = last ? configFor(next, last) : null

      if (moved) await apply(moved, `${name} uses ${next.name}`, providerOfKey(next).id)
      else update(role, { keyRef: next.ref, wanted: null })

      return moved !== null
    },
    async remove(): Promise<void> {
      if (await write(null))
        tell(role === 'cleanup' ? 'Cleanup is off' : 'Speech to text has no model', undo(config))
    },
  }
}

export type Role = ReturnType<typeof useRole>

/** The model of a config, with its data when the list has it. OpenRouter can list one id for both roles. */
export function modelIn(
  models: readonly CatalogModel[],
  id: string,
  role: ModelRole,
): CatalogModel {
  const same = models.filter((model) => model.id === id)

  return same.find((model) => model.role === role) ?? same[0] ?? unlisted(id)
}
