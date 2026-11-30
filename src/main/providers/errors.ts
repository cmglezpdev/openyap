export function redactProviderError(error: unknown, apiKey: string): string {
  let message = error instanceof Error ? error.message : String(error)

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

export async function withProviderKey<T>(apiKey: string, operation: () => Promise<T>): Promise<T> {
  try {
    return await operation()
  } catch (error) {
    throw new Error(redactProviderError(error, apiKey))
  }
}
