import { useEffect, useState } from 'react'
import { PHOTOS } from '../config/photos'
import { loadGallery, withGallery } from '../services/gallery'

/** Todas as fotos do site: começa com as do código e junta as enviadas quando a lista chega. */
export function useGallery() {
  const [photos, setPhotos] = useState(PHOTOS)
  useEffect(() => {
    let cancelled = false
    loadGallery().then((uploaded) => {
      if (!cancelled && uploaded.length) setPhotos(withGallery(uploaded))
    })
    return () => {
      cancelled = true
    }
  }, [])
  return photos
}
