import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from '@/App'
import { SettingsProvider } from '@/settings/settings-context'
import { UpdateProvider } from '@/updates/update-context'
import './globals.css'

const root = document.getElementById('root')

if (!root) throw new Error('Missing renderer root')

createRoot(root).render(
  <StrictMode>
    <SettingsProvider>
      <UpdateProvider>
        <App />
      </UpdateProvider>
    </SettingsProvider>
  </StrictMode>,
)
