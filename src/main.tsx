import '@fontsource/vazirmatn/400.css'
import '@fontsource/vazirmatn/500.css'
import '@fontsource/vazirmatn/600.css'
import '@fontsource/vazirmatn/700.css'
import './index.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { initTheme } from './services/session.ts'

// Apply persisted theme synchronously before React mounts so there is zero flash on reload.
initTheme()

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Root element #root is missing from index.html.')

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
