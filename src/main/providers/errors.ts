import { keyRefusedMessage, providerInfo } from '@shared/providers'
import type { ProviderKind } from '@shared/providers'
import { HttpStatusError, HttpTimeoutError } from '@main/http/http'
import { errorMessage } from '@shared/lib/error-message'

/** The provider answered 401 or 403. `body` holds its reason. */
export class KeyRefused extends Error {
  constructor(
    status: number,
    readonly body: string,
  ) {
    super(`${keyRefusedMessage} (HTTP ${status})`)
  }
}

/** Runs a model listing or a key check, and names its failure without the body of the response. */
export async function named<T>(
  label: 'Model listing' | 'Key check',
  request: () => Promise<T>,
): Promise<T> {
  try {
    return await request()
  } catch (error) {
    if (error instanceof HttpTimeoutError)
      throw new Error(`${label} timed out after ${error.timeoutMs / 1000} seconds`)
    if (!(error instanceof HttpStatusError)) throw new Error(`${label} failed`)
    if (error.status === 401 || error.status === 403) throw new KeyRefused(error.status, error.body)

    throw new Error(`${label} failed (HTTP ${error.status})`)
  }
}

export function redactProviderError(error: unknown, apiKey: string): string {
  let message = errorMessage(error)

  if (apiKey) {
    const encoded = encodeURIComponent(apiKey)

    const variants = [
      apiKey,
      Buffer.from(apiKey).toString('base64'),
      Buffer.from(apiKey).toString('base64url'),
      encoded,
      encoded.replace(/%[0-9A-F]{2}/g, (part) => part.toLowerCase()),
    ]

    for (const value of new Set(variants)) message = message.replaceAll(value, '••••')
  }
  if (error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number')
    message = `HTTP ${error.statusCode}: ${message}`

  return message.replace(/\s+/g, ' ').trim().slice(0, 200)
}

/** A provider with a fixed URL was given one. */
export const urlRefused = (provider: ProviderKind) =>
  new Error(`${providerInfo[provider].name} does not accept a base URL`)
