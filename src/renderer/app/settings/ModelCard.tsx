import { keyMatches } from '@shared/key-binding'
import { useId, useState } from 'react'
import type { SettingsView } from '@shared/app-ipc'
import type { ModelInfo } from '@shared/providers'
import type { ModelDraft } from '@shared/model-draft'
import { baseUrl, keyRef, providerKind } from '@shared/settings'
import type { ModelConfig, ModelRole } from '@shared/settings'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { baseUrlError, changeDraftSource, configFromDraft, draftFromConfig } from './form'

export function ModelCard({
  role,
  config,
  keys,
  onSaved,
  onKeyAdded,
}: {
  role: ModelRole
  config: ModelConfig | null
  keys: SettingsView['keys']
  onSaved(settings: SettingsView): void
  onKeyAdded(key: SettingsView['keys'][number]): void
}) {
  const id = useId()
  const [draft, setDraft] = useState(() => draftFromConfig(config))
  const [newKey, setNewKey] = useState('')
  const [models, setModels] = useState<ModelInfo[]>([])
  const [listingError, setListingError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const complete = configFromDraft(draft)
  const urlError = draft.provider === 'openai-compatible' ? baseUrlError(draft.baseUrl) : null

  const source = {
    provider: draft.provider,
    baseUrl: draft.provider === 'gateway' ? null : draft.baseUrl.trim() || null,
  }

  const matchingKeys = urlError ? [] : keys.filter((key) => keyMatches(key.binding, source))
  const selectedKey = matchingKeys.some((key) => key.ref === draft.keyRef)
  const title = role === 'transcription' ? 'Transcription' : 'Cleanup'

  function changeSource(patch: Partial<ModelDraft>): void {
    setDraft((current) => changeDraftSource(current, patch))
    setModels([])
    setListingError('')
    setMessage('')
  }

  async function loadModels(): Promise<void> {
    const url = baseUrl.safeParse(
      draft.provider === 'gateway' ? null : draft.baseUrl.trim() || null,
    )

    if (!draft.keyRef || !url.success) return

    setBusy(true)
    setModels([])
    setListingError('')

    try {
      const reply = await window.openyapApp.listModels({
        provider: draft.provider,
        baseUrl: url.data,
        keyRef: draft.keyRef,
      })

      if (reply.ok)
        setModels(reply.value.filter((model) => model.role === role || model.role === 'unknown'))
      else setListingError(reply.error)
    } catch {
      setListingError('Could not list models')
    } finally {
      setBusy(false)
    }
  }

  async function addKey(): Promise<void> {
    if (urlError) return

    setBusy(true)
    setMessage('')

    try {
      const reply = await window.openyapApp.addKey({ key: newKey, ...source })

      if (reply.ok) {
        onKeyAdded(reply.value)
        changeSource({ keyRef: reply.value.ref })
        setNewKey('')
      } else setMessage(reply.error)
    } catch {
      setMessage('Could not store key')
    } finally {
      setBusy(false)
    }
  }

  async function save(): Promise<void> {
    if (!complete) return

    setBusy(true)
    setMessage('')

    try {
      const reply = await window.openyapApp.saveModelConfig({ role, config: complete })

      if (reply.ok) {
        onSaved(reply.value)
        setMessage('Saved')
      } else setMessage(reply.error)
    } catch {
      setMessage('Could not save model')
    } finally {
      setBusy(false)
    }
  }

  async function clear(): Promise<void> {
    setBusy(true)
    setMessage('')

    try {
      const reply = await window.openyapApp.saveModelConfig({ role, config: null })

      if (reply.ok) {
        onSaved(reply.value)
        setDraft(draftFromConfig(null))
        setModels([])
        setMessage('Cleared')
      } else setMessage(reply.error)
    } catch {
      setMessage('Could not clear model')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card aria-label={title}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <fieldset disabled={busy} className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor={`${id}-provider`}>Provider</Label>
            <NativeSelect
              id={`${id}-provider`}
              value={draft.provider}
              onChange={(event) => {
                changeSource({ provider: providerKind.parse(event.target.value), model: '' })
              }}
            >
              <NativeSelectOption value="gateway">Vercel AI Gateway</NativeSelectOption>
              <NativeSelectOption value="openai-compatible">OpenAI-compatible</NativeSelectOption>
            </NativeSelect>
          </div>
          {draft.provider === 'openai-compatible' && (
            <div className="grid gap-2">
              <Label htmlFor={`${id}-url`}>Base URL</Label>
              <Input
                id={`${id}-url`}
                type="url"
                aria-invalid={Boolean(urlError)}
                aria-describedby={urlError ? `${id}-url-error` : undefined}
                placeholder="https://api.openai.com/v1"
                value={draft.baseUrl}
                onChange={(event) => {
                  changeSource({ baseUrl: event.target.value })
                }}
              />
              {urlError && (
                <p id={`${id}-url-error`} role="status" className="text-xs text-muted-foreground">
                  {urlError}
                </p>
              )}
            </div>
          )}
          <div className="grid gap-2">
            <Label htmlFor={`${id}-key`}>Stored key</Label>
            <NativeSelect
              id={`${id}-key`}
              value={selectedKey ? (draft.keyRef ?? '') : ''}
              onChange={(event) => {
                changeSource({
                  keyRef: event.target.value ? keyRef.parse(event.target.value) : null,
                })
              }}
            >
              <NativeSelectOption value="">Choose a key</NativeSelectOption>
              {matchingKeys.map((key) => (
                <NativeSelectOption key={key.ref} value={key.ref}>
                  {key.lastFour === null ? 'Unreadable stored key' : `••••${key.lastFour}`}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          {keys.some((key) => key.ref === draft.keyRef && key.lastFour === null) && (
            <p role="status" className="text-sm text-muted-foreground">
              Stored key cannot be read. Add it again.
            </p>
          )}
          <div className="grid gap-2">
            <Label htmlFor={`${id}-new-key`}>New API key</Label>
            <div className="flex gap-2">
              <Input
                id={`${id}-new-key`}
                type="password"
                autoComplete="off"
                value={newKey}
                onChange={(event) => {
                  setNewKey(event.target.value)
                }}
              />
              <Button
                type="button"
                variant="secondary"
                disabled={newKey.trim().length < 5 || Boolean(urlError) || busy}
                onClick={() => {
                  void addKey()
                }}
              >
                Add key
              </Button>
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-model`}>Model</Label>
            <Input
              id={`${id}-model`}
              list={`${id}-models`}
              value={draft.model}
              placeholder="Choose or enter a model ID"
              onChange={(event) => {
                setDraft({ ...draft, model: event.target.value })
                setMessage('')
              }}
            />
            <Button
              type="button"
              variant="secondary"
              disabled={!selectedKey || Boolean(urlError) || busy}
              onClick={() => {
                void loadModels()
              }}
            >
              Load models
            </Button>
            <datalist id={`${id}-models`}>
              {models.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.name ?? model.id}
                </option>
              ))}
            </datalist>
            {listingError && (
              <p role="status" className="break-words text-xs text-muted-foreground">
                {listingError}. Enter a model ID to continue.
              </p>
            )}
          </div>
          <Button
            type="button"
            disabled={!complete || !selectedKey || busy}
            onClick={() => {
              void save()
            }}
          >
            Save
          </Button>
          {config && (
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                void clear()
              }}
            >
              Clear
            </Button>
          )}
          {message && (
            <p role="status" className="break-words text-sm text-muted-foreground">
              {message}
            </p>
          )}
        </fieldset>
      </CardContent>
    </Card>
  )
}
