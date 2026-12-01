import { expect, test } from 'vitest'
import { keyRef } from '@shared/settings'
import { configFromDraft, draftFromConfig } from './form'

const ref = keyRef.parse(crypto.randomUUID())

test('a model draft becomes a config only when provider, URL, key, and model are complete', () => {
  const draft = draftFromConfig(null)

  expect(configFromDraft(draft)).toBeNull()
  expect(configFromDraft({ ...draft, model: 'whisper-1' })).toBeNull()
  expect(configFromDraft({ ...draft, keyRef: ref })).toBeNull()
  expect(configFromDraft({ ...draft, keyRef: ref, model: '   ' })).toBeNull()

  expect(
    configFromDraft({
      provider: 'openai-compatible',
      baseUrl: 'invalid',
      keyRef: ref,
      model: 'model',
    }),
  ).toBeNull()

  expect(
    configFromDraft({
      provider: 'openai-compatible',
      baseUrl: 'https://user:password@example.com',
      keyRef: ref,
      model: 'model',
    }),
  ).toBeNull()

  expect(configFromDraft({ ...draft, keyRef: ref, model: ' model ', baseUrl: 'ignored' })).toEqual({
    provider: 'gateway',
    baseUrl: null,
    keyRef: ref,
    model: 'model',
  })
})

test('compatible model drafts use the default URL or preserve a custom URL', () => {
  const draft = {
    provider: 'openai-compatible',
    baseUrl: '',
    keyRef: ref,
    model: 'whisper-1',
  } as const

  expect(configFromDraft(draft)).toEqual({ ...draft, baseUrl: null })

  expect(configFromDraft({ ...draft, baseUrl: ' http://localhost:9000/v1 ' })).toEqual({
    ...draft,
    baseUrl: 'http://localhost:9000/v1',
  })

  const config = configFromDraft(draft)

  expect(draftFromConfig(config)).toEqual(draft)
})

test('changing provider or base URL clears the selected stored key until explicitly reselected', async () => {
  const { changeDraftSource } = await import('./form')

  const draft = {
    provider: 'openai-compatible',
    baseUrl: 'https://first.example/v1',
    keyRef: ref,
    model: 'model',
  } as const

  expect(changeDraftSource(draft, { provider: 'gateway' }).keyRef).toBeNull()
  expect(changeDraftSource(draft, { baseUrl: 'https://second.example/v1' }).keyRef).toBeNull()
  expect(changeDraftSource(draft, { baseUrl: draft.baseUrl }).keyRef).toBe(ref)
  expect(changeDraftSource(draft, { keyRef: ref }).keyRef).toBe(ref)
})

test('base URL draft errors use shared validation and explain a missing scheme', async () => {
  const { baseUrlError } = await import('./form')

  expect(baseUrlError('localhost:11434/v1')).toContain('Enter a full URL starting with https://')
  expect(baseUrlError('http://remote.example/v1')).toContain('http:// is allowed')
  expect(baseUrlError('http://localhost:11434/v1')).toBeNull()
  expect(baseUrlError('')).toBeNull()
})
