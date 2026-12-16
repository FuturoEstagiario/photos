// Sugestões de música: busca no catálogo da Apple (iTunes Search API) e envio
// para a nossa API .NET, que guarda no Neon e espera a aprovação do Bruno.
import { jsonp } from './itunes'
import { API_URL, visitorId } from './likesApi'

export type SongResult = {
  trackId: number
  trackName: string
  artistName: string
  artworkUrl100?: string
  previewUrl?: string
  trackViewUrl?: string
  trackExplicitness?: 'explicit' | 'notExplicit' | 'cleaned'
}

/** Busca músicas pelo nome ou artista (até 15 resultados, catálogo do Brasil). */
export async function searchSongs(term: string): Promise<SongResult[]> {
  const params = new URLSearchParams({ term, country: 'br', entity: 'song', limit: '15' })
  const data = await jsonp<{ results: SongResult[] }>(`https://itunes.apple.com/search?${params}`)
  // a Apple repete a mesma música em vários álbuns (single, deluxe…): fica a primeira
  const seen = new Set<string>()
  return data.results.filter((t) => {
    if (!t.trackId || !t.trackName) return false
    const key = `${t.trackName}|${t.artistName}`.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export type SuggestOutcome = 'sent' | 'limit' | 'error'

export async function suggestSong(trackId: number): Promise<SuggestOutcome> {
  if (!API_URL) return 'error'
  try {
    const response = await fetch(`${API_URL}/suggestions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitor: visitorId(), trackId }),
    })
    if (response.status === 429) return 'limit'
    return response.ok ? 'sent' : 'error'
  } catch {
    return 'error'
  }
}

export type ApprovedNotice = {
  trackId: number
  trackName: string
  artistName: string
  artworkUrl?: string
}

/** Músicas que este visitante sugeriu e foram aprovadas (cada aviso vem uma vez só). */
export async function takeApprovedNotices(): Promise<ApprovedNotice[]> {
  if (!API_URL) return []
  try {
    const response = await fetch(`${API_URL}/suggestions/notices`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitor: visitorId() }),
    })
    return response.ok ? ((await response.json()) as ApprovedNotice[]) : []
  } catch {
    return []
  }
}

// ---------- Admin ----------
export type SuggestionStatus = 'pending' | 'approved' | 'rejected'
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
}

export class AdminError extends Error {
  status: number
  constructor(status: number) {
    super(`admin ${status}`)
    this.status = status
  }
}

async function admin<T>(key: string, path: string, method = 'GET'): Promise<T> {
  const response = await fetch(`${API_URL}/admin/suggestions${path}`, {
    method,
    headers: { 'X-Admin-Key': key },
  })
  if (!response.ok) throw new AdminError(response.status)
  return (response.status === 204 ? undefined : await response.json()) as T
}

export const listSuggestions = (key: string, status: SuggestionStatus) =>
  admin<Suggestion[]>(key, `?status=${status}`)
export const approveSuggestion = (key: string, trackId: number) =>
  admin<void>(key, `/${trackId}/approve`, 'POST')
export const rejectSuggestion = (key: string, trackId: number) =>
  admin<void>(key, `/${trackId}/reject`, 'POST')
