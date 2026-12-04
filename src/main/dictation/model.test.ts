import { expect, test } from 'vitest'
import { mutantNames, verifyMutant, verifyPipeline } from '@scripts/dictation-model.mjs'

test('every event order preserves the dictation promises', async () => {
  const states = await verifyPipeline(process.env.CI ? 3 : 2)

  expect(states).toBeGreaterThan(0)
}, 60_000)

test.each(mutantNames.map((name, index) => ({ name, index })))(
  'the model catches $name',
  async ({ index }) => {
    await verifyMutant(index)
  },
)
