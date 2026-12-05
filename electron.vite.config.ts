import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

const shared = { '@shared': resolve('src/shared') }

export default defineConfig({
  main: {
    resolve: { alias: { ...shared, '@main': resolve('src/main') } },
    build: { rolldownOptions: { external: ['node:sqlite'] }, externalizeDeps: false },
  },
  preload: {
    resolve: { alias: shared },
    build: {
      lib: {
        entry: { index: resolve('src/preload/index.ts'), app: resolve('src/preload/app.ts') },
        formats: ['cjs'],
      },
      externalizeDeps: false,
    },
  },
  renderer: {
    root: resolve('src/renderer'),
    define: { __BUILD_DATE__: JSON.stringify(new Date().toISOString()) },
    build: {
      rolldownOptions: {
        input: {
          app: resolve('src/renderer/app/index.html'),
          pill: resolve('src/renderer/pill/index.html'),
        },
      },
    },
    resolve: {
      alias: {
        ...shared,
        '@renderer': resolve('src/renderer'),
        '@': resolve('src/renderer/app'),
        '@resources': resolve('resources'),
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'development-csp',
        transformIndexHtml: {
          order: 'pre',
          handler(html, context) {
            if (!context.server) return html

            return html
              .replace("script-src 'self';", "script-src 'self' 'unsafe-inline';")
              .replace(
                "connect-src 'self';",
                "connect-src 'self' ws://localhost:* ws://127.0.0.1:* ws://[::1]:*;",
              )
          },
        },
      },
    ],
  },
})
