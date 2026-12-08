import { providerInfo, providerKind } from '@shared/providers'
import type { ProviderKind, ProviderSource } from '@shared/providers'
import { providers } from './index'
import type { Connection, Providers } from './index'
import type { Provider } from './provider'

type Server = { url: string; fetch: typeof fetch }

/** The registry, with every hosted provider sending its requests to this server. */
export const providersAt = (server: Server): Providers =>
  Object.fromEntries(
    providerKind.options.map((kind) => [
      kind,
      (connection: Connection) => providers[kind]({ ...connection, fetch: server.fetch }),
    ]),
  ) as Providers

/** This provider as the settings name it when it lives at this server. */
export const sourceAt = (provider: ProviderKind, server: Server): ProviderSource => ({
  provider,
  baseUrl: providerInfo[provider].url === 'custom' ? server.url : null,
})

/** This provider, talking to this server with this key. */
export const providerAt = (kind: ProviderKind, server: Server, apiKey = 'fixture-1234'): Provider =>
  providersAt(server)[kind]({ apiKey, ...sourceAt(kind, server) })
