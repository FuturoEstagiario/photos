// Chamadas da página escondida (aprovar sugestões). Ficam separadas das do
// site para só serem baixadas quando a página abre.
import { API_URL } from '../../services/likesApi'
import type { SuggestionStatus } from '../../services/suggestionsApi'
import type { PhotoExif } from '../../config/photos'

export type Suggestion = {
  trackId: number
  trackName: string
  artistName: string
  artworkUrl?: string
  previewUrl?: string
  trackViewUrl?: string
  explicit: boolean
  status: SuggestionStatus
  votes: number
  createdAt: string
  decidedAt?: string
  /** Quem sugeriu, mais recentes primeiro. IPs vazios nas sugestões antigas. */
  voters?: { at: string; ipv4?: string | null; ipv6?: string | null }[]
}

export class CuradoriaError extends Error {
  status: number
  constructor(status: number) {
    super(`curadoria ${status}`)
    this.status = status
  }
}

async function curadoria<T>(key: string, path: string, method = 'GET'): Promise<T> {
  const response = await fetch(`${API_URL}/curadoria/suggestions${path}`, {
    method,
    headers: { 'X-Curadoria-Key': key },
  })
  if (!response.ok) throw new CuradoriaError(response.status)
  return (response.status === 204 ? undefined : await response.json()) as T
}

export const listSuggestions = (key: string, status: SuggestionStatus) =>
  curadoria<Suggestion[]>(key, `?status=${status}`)
export const approveSuggestion = (key: string, trackId: number) =>
  curadoria<void>(key, `/${trackId}/approve`, 'POST')
export const rejectSuggestion = (key: string, trackId: number) =>
  curadoria<void>(key, `/${trackId}/reject`, 'POST')

// ---------- fotos ----------

/** Uma foto enviada (caminhos relativos ao armazenamento: use media()). */
export type GalleryPhoto = {
  id: string
  caption: string
  alt: string
  width: number
  height: number
  src: string
  thumb: string
  wall: string
  blurBg: string
  blurAmb: string
  exif: PhotoExif
  createdAt: string
}

export class UploadError extends Error {
  status: number
  constructor(status: number, detail: string) {
    super(detail)
    this.status = status
  }
}

async function photos<T>(key: string, path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_URL}/curadoria/photos${path}`, {
    ...init,
    headers: {
      'X-Curadoria-Key': key,
      ...(typeof init.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
    },
  })
  if (!response.ok) {
    const problem = (await response.json().catch(() => null)) as { detail?: string } | null
    throw response.status === 401 || response.status === 503 || !problem?.detail
      ? new CuradoriaError(response.status)
      : new UploadError(response.status, problem.detail)
  }
  return (response.status === 204 ? undefined : await response.json()) as T
}

export const listPhotos = (key: string) => photos<GalleryPhoto[]>(key, '')

export function uploadPhoto(key: string, file: File) {
  const form = new FormData()
  form.append('file', file)
  return photos<GalleryPhoto>(key, '', { method: 'POST', body: form })
}

export const describePhoto = (key: string, id: string, caption: string, alt: string) =>
  photos<GalleryPhoto>(key, `/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ caption, alt }),
  })

export const reorderPhotos = (key: string, ids: string[]) =>
  photos<void>(key, '/order', { method: 'PUT', body: JSON.stringify({ ids }) })

export const deletePhoto = (key: string, id: string) =>
  photos<void>(key, `/${encodeURIComponent(id)}`, { method: 'DELETE' })
