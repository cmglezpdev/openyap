import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'
import { BaseSequencer } from 'vitest/node'
import type { TestSpecification } from 'vitest/node'

// Vitest starts the largest files first. The dictation model check is a short file and the slowest
// test, so it started last and ran alone after every other file had finished.
class SlowestFirst extends BaseSequencer {
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const slowest = (file: TestSpecification) => file.moduleId.endsWith('/dictation/model.test.ts')
    const sorted = await super.sort(files)

    return [...sorted.filter(slowest), ...sorted.filter((file) => !slowest(file))]
  }
}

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
    sequence: { sequencer: SlowestFirst },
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
