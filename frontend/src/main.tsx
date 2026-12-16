import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
// Fontes (hospedadas junto com o site): Manrope no texto e nos títulos,
// IBM Plex Mono nos dados técnicos.
import '@fontsource-variable/manrope'
import '@fontsource/ibm-plex-mono/400.css'
import './index.css'
import App from './App.tsx'

// Página do curadoria (aprovar sugestões de música): photos…/#morte_vida_severina. Carregada só
// quando aberta, para não pesar no site.
const Curadoria = lazy(() => import('./components/Curadoria/Curadoria'))
const CURADORIA_HASH = '#morte_vida_severina'
const isCuradoria = window.location.hash === CURADORIA_HASH
window.addEventListener('hashchange', () => {
  if ((window.location.hash === CURADORIA_HASH) !== isCuradoria) window.location.reload()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isCuradoria ? (
      <Suspense fallback={null}>
        <Curadoria />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
)
