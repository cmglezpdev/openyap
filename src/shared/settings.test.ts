import { expect, test } from 'vitest'
import { baseUrl } from './settings'

test.each(['https://example.com/v1', 'https://192.168.1.2/v1', 'http://localhost:11434/v1', 'http://127.0.0.1:9000/v1', 'http://[::1]:9000/v1'])('base URLs accept HTTPS and loopback HTTP: %s', value => {
  expect(baseUrl.safeParse(value).success).toBe(true)
})

test.each(['localhost:11434/v1', 'http://example.com/v1', 'http://192.168.1.2/v1', 'http://localhost.evil.test/v1', 'https://user:pass@example.com/v1', 'https://example.com/v1?token=private', 'https://example.com/v1#fragment', 'https://example.com/v1?', 'https://example.com/v1#', 'file:///tmp/models'])('base URLs reject unsafe or incomplete URLs: %s', value => {
  expect(baseUrl.safeParse(value).success).toBe(false)
})
