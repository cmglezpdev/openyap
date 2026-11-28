import { expect, test } from 'vitest'
import { APP_NAME } from './app'

test('the app identifies itself as OpenYap', () => {
  expect(APP_NAME).toBe('OpenYap')
})
