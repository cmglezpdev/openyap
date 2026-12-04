import { defineConfig } from 'astro/config'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  site: 'https://openyap.cmglezp.dev',
  output: 'static',
  vite: { plugins: [tailwindcss()] },
})
