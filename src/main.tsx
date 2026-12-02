import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './theme/fonts'
import './theme/tokens.css'
import App from './App.tsx'
import { initTheme } from './theme/themes'
import { persistStorage } from './storage/persist'

void initTheme()
void persistStorage()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
