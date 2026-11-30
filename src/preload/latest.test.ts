import { expect, test } from 'vitest'
import { bufferLatest } from './latest'

test('the latest value sent before anyone listens reaches the first listener once', () => {
  let send = (_value: string): void => {}

  const subscribe = bufferLatest<string>((listener) => {
    send = listener
  })

  const first: string[] = []
  const second: string[] = []

  send('settings')
  send('history')

  const off = subscribe((value) => {
    first.push(value)
  })

  expect(first).toEqual(['history'])
  send('prompt')
  expect(first).toEqual(['history', 'prompt'])
  off()

  subscribe((value) => {
    second.push(value)
  })

  expect(second).toEqual([])
  send('dictionary')
  expect(second).toEqual(['dictionary'])
  expect(first).toEqual(['history', 'prompt'])
})

test('a value sent between two subscriptions waits for the next one', () => {
  let send = (_value: string): void => {}

  const subscribe = bufferLatest<string>((listener) => {
    send = listener
  })

  subscribe(() => {})()
  send('settings')

  const received: string[] = []

  subscribe((value) => {
    received.push(value)
  })

  expect(received).toEqual(['settings'])
})
