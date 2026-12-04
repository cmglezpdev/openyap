import { expect, test } from 'vitest'
// oxlint-disable-next-line no-restricted-imports -- Integration coverage for the main-to-renderer key error contract.
import { providers } from '@main/providers'
// oxlint-disable-next-line no-restricted-imports -- Use the real local provider fixture.
import { providerServer } from '@main/providers/test-server'
import { rejected } from './keys'

test.each([
  { name: 'a provider-rejected key', options: { acceptedKey: 'accepted-key' }, rejected: true },
  {
    name: 'a server unable to list models',
    options: { error: 'Model listing unavailable' },
    rejected: false,
  },
])('key checks distinguish $name', async ({ options, rejected: isRejected }) => {
  const server = await providerServer('openai-compatible', options)

  try {
    const client = providers['openai-compatible']({ apiKey: 'wrong-key', baseUrl: server.url })
    const error = await client.checkKey().catch((error: unknown) => error)

    expect(error).toBeInstanceOf(Error)
    if (!(error instanceof Error)) throw new Error('The key check unexpectedly succeeded')

    expect(rejected(error.message)).toBe(isRejected)
  } finally {
    await server.close()
  }
})
