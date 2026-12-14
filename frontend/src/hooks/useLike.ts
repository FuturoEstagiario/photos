import { useCallback, useState } from 'react'

const key = (photoId: string) => `photos:like:${photoId}`

function read(photoId: string) {
  try {
    return localStorage.getItem(key(photoId)) === '1'
  } catch {
    return false
  }
}

/**
 * Curtida de uma foto, guardada só neste aparelho (localStorage).
 * Quando o backend existir, este hook passa a chamar a API para ter o total
 * de curtidas de todo mundo.
 */
export function useLike(photoId: string) {
  const [stored, setStored] = useState(() => ({ id: photoId, liked: read(photoId) }))
  // Trocou de foto: lê a curtida da nova.
  if (stored.id !== photoId) setStored({ id: photoId, liked: read(photoId) })
  const liked = stored.id === photoId ? stored.liked : read(photoId)

  const save = useCallback(
    (value: boolean) => {
      setStored({ id: photoId, liked: value })
      try {
        if (value) localStorage.setItem(key(photoId), '1')
        else localStorage.removeItem(key(photoId))
      } catch {
        // Navegação privada ou armazenamento bloqueado: vale só nesta visita.
      }
    },
    [photoId],
  )

  const like = useCallback(() => save(true), [save])
  const toggle = useCallback(() => save(!liked), [liked, save])

  return { liked, like, toggle }
}
