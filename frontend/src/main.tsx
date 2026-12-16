import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
// Fontes (hospedadas junto com o site): Manrope no texto e nos títulos,
// IBM Plex Mono nos dados técnicos.
import '@fontsource-variable/manrope'
import '@fontsource/ibm-plex-mono/400.css'
import './index.css'
import App from './App.tsx'

// Página escondida (aprovar sugestões de música). O endereço dela não fica
// escrito em lugar nenhum do código: só o SHA-256 dele, que não dá para
// desfazer. Carregada só quando aberta, para não pesar no site.
const Panel = lazy(() => import('./components/Curadoria/Curadoria'))
const PANEL_SHA256 = 'f5107edd81049e8299ebcd30e52ac14b528b0ba21a6f0ba5dd2bc4db8a511f75'

async function sha256(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const isPanel = async () =>
  window.location.hash.length > 1 && (await sha256(window.location.hash)) === PANEL_SHA256

const root = createRoot(document.getElementById('root')!)

async function start() {
  const panel = await isPanel()
  window.addEventListener('hashchange', async () => {
    if ((await isPanel()) !== panel) window.location.reload()
  })
  root.render(
    <StrictMode>
      {panel ? (
        <Suspense fallback={null}>
          <Panel />
        </Suspense>
      ) : (
        <App />
      )}
    </StrictMode>,
  )
}

void start()
