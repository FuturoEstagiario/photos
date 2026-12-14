import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Fontes (hospedadas junto com o site): Manrope no texto e nos títulos,
// IBM Plex Mono nos dados técnicos.
import '@fontsource-variable/manrope'
import '@fontsource/ibm-plex-mono/400.css'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
