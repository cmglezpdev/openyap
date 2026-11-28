import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: {},
  preload: {
    build: {
      lib: { formats: ['cjs'] },
    },
  },
  renderer: {
    root: resolve('src/renderer/app'),
    build: {
      rolldownOptions: {
        input: resolve('src/renderer/app/index.html'),
      },
    },
    resolve: {
      alias: { '@': resolve('src/renderer/app') },
    },
    plugins: [react(), tailwindcss()],
  },
})
