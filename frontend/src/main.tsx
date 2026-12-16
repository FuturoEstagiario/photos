import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
// Fontes (hospedadas junto com o site): Manrope no texto e nos títulos,
// IBM Plex Mono nos dados técnicos.
import '@fontsource-variable/manrope'
import '@fontsource/ibm-plex-mono/400.css'
import './index.css'
import App from './App.tsx'

// Página do admin (aprovar sugestões de música): photos…/#morte_vida_severina. Carregada só
// quando aberta, para não pesar no site.
const Admin = lazy(() => import('./components/Admin/Admin'))
const ADMIN_HASH = '#morte_vida_severina'
const isAdmin = window.location.hash === ADMIN_HASH
window.addEventListener('hashchange', () => {
  if ((window.location.hash === ADMIN_HASH) !== isAdmin) window.location.reload()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isAdmin ? (
      <Suspense fallback={null}>
        <Admin />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
)
