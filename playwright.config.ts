import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.spec.ts',
  // The helper is a Swift program for macOS.
  testIgnore: process.platform === 'darwin' ? [] : '**/helper.spec.ts',
  fullyParallel: false,
  // Each test launches its own app. On a Mac they share your clipboard and screen, so they take turns.
  workers: process.platform === 'linux' ? 2 : 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  // The first launch on a fresh CI runner can take 8 seconds.
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  outputDir: './test-results',
  reporter: 'list',
})
