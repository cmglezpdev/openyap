import type { ProviderSource } from '@shared/providers'
import type { KeyRef } from '@shared/settings'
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
  const client = providers[provider]({ apiKey, baseUrl })

  async function redacted<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation()
    } catch (error) {
      throw new Error(redactProviderError(error, apiKey))
    }
  }

  return {
    listModels: () => redacted(() => client.listModels()),
    checkKey: () => redacted(() => client.checkKey()),
    transcribe: (model, audio) => redacted(() => client.transcribe(model, audio)),
    clean: (model, input) => redacted(() => client.clean(model, input)),
  }
}

/** The provider for a saved key. Reading the key checks that it is bound to this provider. */
export async function connect(
  { providers, secrets }: { providers: Providers; secrets: SecretStore },
  source: ProviderSource & { keyRef: KeyRef },
): Promise<Provider> {
  return withKey(providers, source, await secrets.read(source.keyRef, source))
}
