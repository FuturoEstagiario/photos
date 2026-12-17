import { useEffect, useState } from 'react'
import { PHOTOS } from '../config/photos'
import { loadGallery, withGallery } from '../services/gallery'

/** Quanto a abertura espera a lista das fotos enviadas antes de montar o mural. */
const WAIT_MS = 1200

/**
 * Todas as fotos do site: começa com as do código e junta as enviadas quando
 * a lista chega. `ready`: a lista chegou (ou cansou de esperar) — a abertura
 * monta o mural uma vez só, sem trocar as fotos de lugar depois.
 */
export function useGallery() {
  const [photos, setPhotos] = useState(PHOTOS)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => setReady(true), WAIT_MS)
    loadGallery().then((uploaded) => {
      if (cancelled) return
      if (uploaded.length) setPhotos(withGallery(uploaded))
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
