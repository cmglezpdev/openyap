import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: {},
  preload: {
    build: {
      lib: { entry: { index: resolve('src/preload/index.ts'), app: resolve('src/preload/app.ts') }, formats: ['cjs'] },
      externalizeDeps: false,
    },
  },
  renderer: {
    root: resolve('src/renderer'),
    build: {
      rolldownOptions: {
        input: {
          app: resolve('src/renderer/app/index.html'),
          pill: resolve('src/renderer/pill/index.html'),
        },
      },
    },
    resolve: {
      alias: { '@': resolve('src/renderer/app') },
    },
    plugins: [react(), tailwindcss()],
  },
})
