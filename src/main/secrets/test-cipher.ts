import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import type { Cipher } from './store'

export function testCipher(): Cipher {
  const key = randomBytes(32)

  return {
    isAvailable: async () => true,
    async encrypt(plain) {
      const iv = randomBytes(16)
      const cipher = createCipheriv('aes-256-cbc', key, iv)

      return Buffer.concat([iv, cipher.update(plain, 'utf8'), cipher.final()])
    },
    async decrypt(data) {
      const decipher = createDecipheriv('aes-256-cbc', key, data.subarray(0, 16))

      return Buffer.concat([decipher.update(data.subarray(16)), decipher.final()]).toString('utf8')
    },
  }
}
