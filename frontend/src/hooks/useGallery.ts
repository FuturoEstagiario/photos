import { useEffect, useState } from 'react'
import { PHOTOS, wallOf, type Photo } from '../config/photos'
import { loadGallery, withGallery } from '../services/gallery'

/**
 * Quanto a abertura espera, no máximo, para montar o mural: a lista das fotos e
 * as miniaturas do mural já baixadas. Passou disso, monta com o que tiver.
 */
const WAIT_MS = 2200

// A lista começa a ser pedida assim que o código carrega, antes de o React
// desenhar a primeira tela (antes esperava o componente montar).
const firstLoad = loadGallery()

/**
 * Baixa e decodifica as miniaturas do mural (são ~13, repetidas no muro): o
 * mural entra já com as fotos, em vez de quadros escuros que vão se enchendo.
 */
function preloadWall(photos: Photo[]) {
  return Promise.all(
    photos.map((photo) => {
      const img = new Image()
      img.fetchPriority = 'high'
      img.decoding = 'async'
      img.src = wallOf(photo)
      return img.decode().catch(() => {})
    }),
  )
}

/**
 * Todas as fotos do site (do banco; as do código ficam de reserva). `ready`:
 * a lista e as miniaturas do mural chegaram (ou cansou de esperar) — a
 * abertura monta o mural uma vez só, sem trocar as fotos de lugar depois.
 */
export function useGallery() {
  const [photos, setPhotos] = useState(PHOTOS)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => setReady(true), WAIT_MS)
    firstLoad
      .then(async (uploaded) => {
        if (cancelled) return
        const list = withGallery(uploaded)
        if (uploaded.length) setPhotos(list)
        await preloadWall(list)
      })
      .finally(() => {
        if (cancelled) return
        setReady(true)
        window.clearTimeout(timer)
      })
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [])
  return { photos, ready }
}
