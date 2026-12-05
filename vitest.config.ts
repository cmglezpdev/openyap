import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@scripts': resolve('scripts'),
      '@shared': resolve('src/shared'),
      '@main': resolve('src/main'),
      '@renderer': resolve('src/renderer'),
      '@': resolve('src/renderer/app'),
    },
  },
  test: {
    environment: 'node',
    projects: [
      {
        extends: true,
        test: {
          name: 'app',
          include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'scripts/**/*.test.ts'],
        },
      },
      // site/ is its own pnpm project, and its tests need site/node_modules for astro's
      // tsconfig. Install it with `pnpm --dir site install`, then run `pnpm test:site`.
      { extends: true, test: { name: 'site', include: ['site/**/*.test.ts'] } },
    ],
  },
})
