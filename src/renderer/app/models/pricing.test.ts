import { describe, expect, test } from 'vitest'
import type { UsageEntry } from '@shared/usage'
import { monthly, perMillion, priceLine, priceRank, tagsOf, usageOf } from './pricing'

const now = Date.parse('2026-12-01T12:00:00.000Z')

function entry(patch: Partial<UsageEntry>): UsageEntry {
  return {
    id: 1,
    sessionId: null,
    kind: 'transcription',
    createdAt: '2026-11-20T12:00:00.000Z',
    provider: 'gateway',
    model: 'a',
    text: '',
    elapsedMs: 500,
    audioSeconds: 60,
    inputTokens: null,
    outputTokens: null,
    costUsd: null,
    words: 1,
    target: null,
    ...patch,
  }
}

const price = (patch: Partial<Parameters<typeof monthly>[1]>) => ({
  inputPerMillion: null,
  outputPerMillion: null,
  perMinute: null,
  ...patch,
})

describe('the last 30 days', () => {
  const entries = [
    entry({ audioSeconds: 90, costUsd: 0.25 }),
    entry({ audioSeconds: 30, elapsedMs: 900 }),
    entry({ createdAt: '2026-10-01T12:00:00.000Z', audioSeconds: 6000, elapsedMs: 700 }),
    entry({ kind: 'cleanup', model: 'b', inputTokens: 2_000_000, outputTokens: 1_000_000 }),
  ]

  test('count only recent requests of the role, and speeds count all of them', () => {
    expect(usageOf('transcription', entries, now)).toEqual({
      month: { minutes: 2, tokensIn: 0, tokensOut: 0 },
      speeds: new Map([['a', { count: 3, ms: 700 }]]),
      spent: new Map([['a', 0.25]]),
    })
  })

  test('an even count of requests has the mean of the middle two as its median', () => {
    const own = [entry({ elapsedMs: 9000 }), entry({ elapsedMs: 1000 })]

    expect(usageOf('transcription', own, now).speeds.get('a')).toEqual({ count: 2, ms: 5000 })
  })

  test('price a model by minute for speech and by token for cleanup', () => {
    const speech = usageOf('transcription', entries, now).month
    const cleanup = usageOf('cleanup', entries, now).month

    expect(monthly('transcription', price({ perMinute: 0.01 }), speech)).toBeCloseTo(0.02)

    expect(
      monthly('cleanup', price({ inputPerMillion: 1, outputPerMillion: 3 }), cleanup),
    ).toBeCloseTo(5)
  })

  test('have no price without usage or without a listed price', () => {
    expect(monthly('transcription', price({ perMinute: 0.01 }), null)).toBeNull()

    expect(
      monthly('transcription', price({ inputPerMillion: 1, outputPerMillion: 2 }), {
        minutes: 2,
        tokensIn: 0,
        tokensOut: 0,
      }),
    ).toBeNull()
  })
})

test('a speech model billed by token shows its token price, and sorts after those billed by minute', () => {
  const byToken = price({ inputPerMillion: 1.25, outputPerMillion: 5 })

  expect(priceLine('transcription', byToken)).toBe('$1.25 in · $5.00 out per 1M')
  expect(priceLine('transcription', price({ perMinute: 0.003 }))).toBe('$0.0030 per minute')
  expect(priceLine('cleanup', price({}))).toBe('No price listed')
  expect(priceLine('cleanup', price({ inputPerMillion: 0, outputPerMillion: 0 }))).toBe('Free')
  expect(priceRank('transcription', byToken, null)).toBe(Infinity)
  expect(priceRank('transcription', price({ perMinute: 0.003 }), null)).toBeLessThan(1)
})

test('prices per million keep the digits that matter', () => {
  expect([0, 0.03, 0.375, 0.1, 2, 12.5].map(perMillion)).toEqual([
    '$0',
    '$0.03',
    '$0.375',
    '$0.10',
    '$2.00',
    '$12.50',
  ])
})

test('tags name the cheapest paid model and the fastest of the models used enough', () => {
  const models = [
    { id: 'free', price: price({ perMinute: 0 }) },
    { id: 'cheap', price: price({ perMinute: 0.001 }) },
    { id: 'mid', price: price({ perMinute: 0.002 }) },
    { id: 'dear', price: price({ perMinute: 0.003 }) },
  ]

  const tags = tagsOf('transcription', models, {
    month: null,
    spent: new Map(),
    speeds: new Map([
      ['mid', { count: 20, ms: 400 }],
      ['dear', { count: 40, ms: 300 }],
      ['cheap', { count: 3, ms: 100 }],
    ]),
  })

  expect([...tags].map(([id, list]) => [id, list.map((tag) => tag.label)])).toEqual([
    ['cheap', ['Cheapest']],
    ['dear', ['Your fastest']],
  ])
})
