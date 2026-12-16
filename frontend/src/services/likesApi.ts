/**
 * API de curtidas (backend .NET no Render, banco Postgres no Neon).
 * Sem VITE_API_URL o site continua funcionando, com as curtidas só neste
 * aparelho.
 */
export const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '')

export type PhotoLikes = { photoId: string; count: number; liked: boolean }

const VISITOR_KEY = 'photos:visitor'
let sessionVisitor: string | undefined

/** Código anônimo deste navegador: criado na primeira visita, guardado no localStorage. */
export function visitorId(): string {
  try {
    const saved = localStorage.getItem(VISITOR_KEY)
    if (saved) return saved
    const id = crypto.randomUUID()
    localStorage.setItem(VISITOR_KEY, id)
    return id
  } catch {
    // armazenamento bloqueado: um código só para esta visita
    return (sessionVisitor ??= crypto.randomUUID())
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  if (!response.ok) throw new Error(`API ${response.status}`)
  return (await response.json()) as T
}

export const getLikes = () =>
  call<PhotoLikes[]>(`/likes?visitor=${encodeURIComponent(visitorId())}`)

export const likePhoto = (photoId: string) =>
  call<PhotoLikes>(`/photos/${encodeURIComponent(photoId)}/like`, {
    method: 'PUT',
    body: JSON.stringify({ visitor: visitorId() }),
  })

export const unlikePhoto = (photoId: string) =>
  call<PhotoLikes>(
    `/photos/${encodeURIComponent(photoId)}/like?visitor=${encodeURIComponent(visitorId())}`,
    { method: 'DELETE' },
  )
