export function redactProviderError(error: unknown, apiKey: string): string {
  const message = error instanceof Error ? error.message : String(error)
  return apiKey ? message.replaceAll(apiKey, '••••') : message
}

export async function withProviderKey<T>(apiKey: string, operation: () => Promise<T>): Promise<T> {
  try {
    return await operation()
  } catch (error) {
    throw new Error(redactProviderError(error, apiKey))
  }
}
