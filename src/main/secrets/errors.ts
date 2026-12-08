import type { KeyBinding } from '@shared/secrets/binding'
import { providerInfo } from '@shared/providers'

/** Every way the key store fails. The app window shows these messages as they are. */
export const keyErrors = {
  missing: () => new Error('Stored key is missing'),
  nameTaken: () => new Error('Another key has this name'),
  notRestorable: () => new Error('This key cannot be restored'),
  metadataMissing: () => new Error('Key metadata is missing'),
  fileUnreadable: () => new Error('Could not read encrypted keys'),
  storageUnavailable: () => new Error('Secure key storage is unavailable'),
  notEncrypted: () => new Error('Could not encrypt key'),
  unreadable: () => new Error('Stored key cannot be read. Add it again.'),
  unreplaceable: () => new Error('Stored key cannot be read. Delete it and add it again.'),
  unprotected: () =>
    new Error(
      'OpenYap could not protect this key at startup. Restart OpenYap, or add the key again.',
    ),
  /** The key is sealed for another provider or another origin. */
  boundElsewhere(binding: KeyBinding | null) {
    const owner =
      binding === null
        ? 'an unknown provider'
        : (binding.origin ?? providerInfo[binding.provider].name)

    return new Error(`This key was added for ${owner}. Add it again for this provider.`)
  },
}
