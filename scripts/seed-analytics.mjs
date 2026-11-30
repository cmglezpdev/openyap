import './register-typescript.mjs'

const { seedUsage } = await import('../src/main/storage/usage-fixture.ts')
const directory = process.argv[2]
const count = Number(process.argv[3] ?? 10000)

if (!directory || !Number.isSafeInteger(count) || count < 1)
  throw new Error('Usage: node scripts/seed-analytics.mjs <isolated user-data directory> [count]')

console.log(JSON.stringify(seedUsage(directory, count)))
