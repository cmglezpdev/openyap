import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from '@/App'
import { Toaster } from '@/components/ui/sonner'
import { SettingsProvider } from '@/settings-context'
import './globals.css'

const root = document.getElementById('root')

if (!root) throw new Error('Missing renderer root')

createRoot(root).render(
  <StrictMode>
    <SettingsProvider>
      <App />
      <Toaster />
    </SettingsProvider>
  </StrictMode>,
)
