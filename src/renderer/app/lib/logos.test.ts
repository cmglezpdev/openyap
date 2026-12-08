import { expect, test } from 'vitest'
import { hasLogo, labOf, logoId, providerOf } from './logos'

test('a model shows the lab that the provider gave, and its display name', () => {
  expect(labOf('openai/whisper-1', 'openai')).toEqual({ id: 'openai', name: 'OpenAI' })
  expect(labOf('moonshotai/kimi-k2', 'moonshotai')).toEqual({ id: 'moonshot', name: 'Moonshot AI' })
  expect(labOf('acme/model', 'acme')).toEqual({ id: 'acme', name: 'acme' })
})

test('a model without a lab shows the lab of its prefix or of its family', () => {
  expect(labOf('meta-llama/llama-4-scout')).toEqual({ id: 'meta', name: 'Meta' })
  expect(labOf('whisper-large-v3')).toEqual({ id: 'openai', name: 'OpenAI' })
  expect(labOf('acme/gemma-3')).toEqual({ id: 'google', name: 'Google' })
  expect(labOf('acme/model')).toEqual({ id: 'acme', name: 'acme' })
  expect(labOf('cleanup-model')).toEqual({ id: 'generic', name: 'Other' })
  expect(labOf('constructor/model').id).toBe('constructor')
})

test('a key shows its provider', () => {
  expect(providerOf({ provider: 'gateway', baseUrl: null })).toEqual({
    id: 'vercel',
    name: 'Vercel AI Gateway',
  })

  expect(providerOf({ provider: 'openrouter', baseUrl: null })).toEqual({
    id: 'openrouter',
    name: 'OpenRouter',
  })

  expect(providerOf({ provider: 'openai-compatible', baseUrl: null }).id).toBe('openai')

  expect(
    providerOf({ provider: 'openai-compatible', baseUrl: 'https://api.groq.com/openai/v1' }),
  ).toEqual({ id: 'groq', name: 'api.groq.com' })

  expect(
    providerOf({ provider: 'openai-compatible', baseUrl: 'http://localhost:11434/v1' }),
  ).toEqual({ id: 'generic', name: 'localhost:11434' })
})

test('only ids with a mark have a logo', () => {
  expect(logoId('MoonshotAI')).toBe('moonshot')
  expect(hasLogo('moonshotai')).toBe(true)
  expect(hasLogo('acme')).toBe(false)
  expect(hasLogo('constructor')).toBe(false)
})
