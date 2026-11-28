import { expect, test } from 'vitest'
import { keyRef } from '../../../shared/settings'
import { configFromDraft, draftFromConfig } from './form'

const ref = keyRef.parse(crypto.randomUUID())

test('a model draft becomes a config only when provider, URL, key, and model are complete', () => {
  const draft = draftFromConfig(null)
  expect(configFromDraft(draft)).toBeNull()
  expect(configFromDraft({ ...draft, model: 'whisper-1' })).toBeNull()
  expect(configFromDraft({ ...draft, keyRef: ref })).toBeNull()
  expect(configFromDraft({ ...draft, keyRef: ref, model: '   ' })).toBeNull()
  expect(configFromDraft({ provider: 'openai-compatible', baseUrl: 'invalid', keyRef: ref, model: 'model' })).toBeNull()
  expect(configFromDraft({ provider: 'openai-compatible', baseUrl: 'https://user:password@example.com', keyRef: ref, model: 'model' })).toBeNull()
  expect(configFromDraft({ ...draft, keyRef: ref, model: ' model ', baseUrl: 'ignored' })).toEqual({ provider: 'gateway', baseUrl: null, keyRef: ref, model: 'model' })
})

test('compatible model drafts use the default URL or preserve a custom URL', () => {
  const draft = { provider: 'openai-compatible', baseUrl: '', keyRef: ref, model: 'whisper-1' } as const
  expect(configFromDraft(draft)).toEqual({ ...draft, baseUrl: null })
  expect(configFromDraft({ ...draft, baseUrl: ' http://localhost:9000/v1 ' })).toEqual({ ...draft, baseUrl: 'http://localhost:9000/v1' })
  const config = configFromDraft(draft)
  expect(draftFromConfig(config)).toEqual(draft)
})
