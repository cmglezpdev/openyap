import { money } from '@/lib/money'
import { expect, test } from 'vitest'
import {
  clock,
  metricFormat,
  minutes,
  moneyExact,
  numberFormat,
  numberRangeText,
} from '@/analytics/format'
import { modelName } from '@/analytics/models'

test('money shows the digits that matter', () => {
  expect([0, 12.4, 0.0409, 0.0032, 0.00032].map(money)).toEqual([
    '$0.00',
    '$12.40',
    '$0.0409',
    '$0.0032',
    '$0.00032',
  ])

  expect(moneyExact(0.03)).toBe('$0.03')
  expect(moneyExact(0.0000269)).toBe('$0.0000269')
  expect(moneyExact(null)).toBe('Not recorded')
  expect(metricFormat.cost.parts(0.0393)).toEqual([{ text: '$0.03' }, { text: '93', role: 'rest' }])
})

test('audio steps from seconds to minutes to hours and never shows 60 min', () => {
  expect([0.4, 15.71, 125, 119.9].map(minutes)).toEqual([
    '24 s',
    '15.7 min',
    '2 h 05 min',
    '2 h 00 min',
  ])

  expect(metricFormat.minutes.parts(125)).toEqual([
    { text: '2' },
    { text: 'h', role: 'unit' },
    { text: '05' },
    { text: 'min', role: 'unit' },
  ])

  expect(clock(9.6)).toBe('0:10')
})

test('cost ticks get the decimals of the finest one', () => {
  expect(metricFormat.cost.axis(0.01, 0.005)).toBe('$0.010')
  expect(metricFormat.cost.axis(20, 10)).toBe('$20')
})

test('a range names its open end', () => {
  expect(numberRangeText('words', [10, Infinity])).toBe('from 10')
  expect(numberRangeText('latency', [0, 900])).toBe('up to 900 ms')
  expect(numberRangeText('audio', [5, 30])).toBe('5 s to 30 s')
})

test('a range end snaps to the value its label shows', () => {
  expect(numberFormat.words.snap(4.4)).toBe(4)
  expect(numberFormat.audio.snap(59.6)).toBe(60)
  expect(numberFormat.latency.snap(1234)).toBe(1230)
  expect(numberFormat.latency.snap(412.4)).toBe(412)
  expect(numberFormat.cost.snap(0.012345)).toBe(0.0123)
  expect(numberFormat.cost.snap(2.345)).toBe(2.35)
  expect(numberRangeText('words', [numberFormat.words.snap(4.4), Infinity])).toBe('from 4')
})

test('model names are read from ids', () => {
  expect(
    [
      'anthropic/claude-haiku-5.5',
      'openai/gpt-4o-mini',
      'whisper-large-v3-turbo',
      'elevenlabs/scribe-v2',
      'microsoft/mai-transcribe-2',
    ].map(modelName),
  ).toEqual([
    'Claude Haiku 5.5',
    'GPT-4o Mini',
    'Whisper Large v3 Turbo',
    'Scribe v2',
    'MAI Transcribe 2',
  ])
})
