import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import type { Cipher } from './store'

// GCM, because CBC accepts a wrong key about once in 256 tries and returns garbage instead of throwing.
export function testCipher(): Cipher {
  const key = randomBytes(32)

  return {
    isAvailable: async () => true,
    async encrypt(plain) {
      const iv = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', key, iv)
      const sealed = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])

      return Buffer.concat([iv, cipher.getAuthTag(), sealed])
    },
    async decrypt(data) {
      const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12))

      decipher.setAuthTag(data.subarray(12, 28))

      return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8')
    },
  }
}
