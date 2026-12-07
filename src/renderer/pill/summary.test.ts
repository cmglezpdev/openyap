import { expect, test } from 'vitest'
import { costText, wordsText } from './summary'

test.each([
  [0, '0¢'],
  [0.0000004, '0.00004¢'],
  [0.0021, '0.21¢'],
  [0.034, '3.4¢'],
  [0.1234, '12¢'],
  [0.5, '50¢'],
  [0.996, '$1.00'],
  [1, '$1.00'],
  [12.5, '$12.50'],
  [1234.567, '$1,234.57'],
])('costText(%d) is %s', (usd, text) => {
  expect(costText(usd)).toBe(text)
})

test.each([
  [1, '1 word'],
  [15, '15 words'],
  [999, '999 words'],
  [1000, '1,000 words'],
  [1580, '1,580 words'],
  [9999, '9,999 words'],
  [10000, '10K words'],
  [12345, '12.3K words'],
  [100000, '100K words'],
  [1250000, '1.25M words'],
])('wordsText(%d) is %s', (words, text) => {
  expect(wordsText(words)).toBe(text)
})
