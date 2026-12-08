import type { ProviderSource } from '@shared/providers'
import type { KeyRef } from '@shared/secrets/schema'
import type { SecretStore } from '@main/secrets/store'
import { redactProviderError } from './errors'
import type { Providers } from './index'
import type { Provider } from './provider'

/** The provider for this key, whose errors never show the key. */
export function withKey(
  providers: Providers,
  { provider, baseUrl }: ProviderSource,
  apiKey: string,
): Provider {
  const redact = (error: unknown) => new Error(redactProviderError(error, apiKey))

  async function redacted<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation()
    } catch (error) {
      throw redact(error)
    }
  }

  let client: Provider

  try {
    client = providers[provider]({ apiKey, baseUrl })
  } catch (error) {
    throw redact(error)
  }

  return {
    listModels: () => redacted(() => client.listModels()),
    checkKey: () => redacted(() => client.checkKey()),
    transcriber: (model) => ({
      transcribe: (audio) => redacted(() => client.transcriber(model).transcribe(audio)),
    }),
    cleaner: (model) => ({
      clean: (input) => redacted(() => client.cleaner(model).clean(input)),
    }),
  }
}

/** The provider for a saved key. Reading the key checks that it is bound to this provider. */
export async function connect(
  { providers, secrets }: { providers: Providers; secrets: SecretStore },
  source: ProviderSource & { keyRef: KeyRef },
): Promise<Provider> {
  return withKey(providers, source, await secrets.read(source.keyRef, source))
}
