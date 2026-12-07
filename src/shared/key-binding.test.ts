import { expect, test } from 'vitest'
import { modelConfig } from './settings'
import { bindingFor, keyMatches } from './key-binding'

const keyRef = '00000000-0000-4000-8000-000000000000'

test('an OpenRouter model config has no base URL', () => {
  const config = { provider: 'openrouter', baseUrl: null, keyRef, model: 'openai/whisper-1' }

  expect(modelConfig.parse(config)).toEqual(config)

  expect(
    modelConfig.safeParse({ ...config, baseUrl: 'https://openrouter.ai/api/v1' }).success,
  ).toBe(false)
})

test('a hosted key works only for its own provider', () => {
  const openrouter = { provider: 'openrouter', baseUrl: null } as const
  const gateway = { provider: 'gateway', baseUrl: null } as const

  expect(bindingFor(openrouter)).toEqual({ provider: 'openrouter' })
  expect(keyMatches(bindingFor(openrouter), openrouter)).toBe(true)
  expect(keyMatches(bindingFor(openrouter), gateway)).toBe(false)
  expect(keyMatches(bindingFor(gateway), openrouter)).toBe(false)

  expect(
    keyMatches(bindingFor(openrouter), {
      provider: 'openai-compatible',
      baseUrl: 'https://openrouter.ai/api/v1',
    }),
  ).toBe(false)
})
