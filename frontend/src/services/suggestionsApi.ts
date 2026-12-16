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

export type SuggestOutcome = 'sent' | 'already' | 'limit' | 'error'

// Ids das músicas já sugeridas neste navegador: marcam a busca na hora, antes
// da API responder (e se ela estiver fora do ar).
const SENT_KEY = 'photos:suggested'

export function loadSentIds(): Set<number> {
  try {
    const ids = JSON.parse(localStorage.getItem(SENT_KEY) ?? '[]') as unknown
    return new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === 'number') : [])
  } catch {
    return new Set()
  }
}

function rememberSent(trackId: number) {
  try {
    const ids = [trackId, ...[...loadSentIds()].filter((id) => id !== trackId)].slice(0, 500)
    localStorage.setItem(SENT_KEY, JSON.stringify(ids))
  } catch {
    // sem armazenamento: a API ainda sabe
  }
}

export async function suggestSong(trackId: number): Promise<SuggestOutcome> {
  if (!API_URL) return 'error'
  try {
    const response = await fetch(`${API_URL}/suggestions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitor: visitorId(), trackId }),
    })
    if (response.status === 429) return 'limit'
    if (!response.ok) return 'error'
    rememberSent(trackId)
    const body = (await response.json().catch(() => null)) as { already?: boolean } | null
    return body?.already ? 'already' : 'sent'
  } catch {
    return 'error'
  }
}

/**
 * Músicas que este navegador já sugeriu (id → pending | approved | rejected).
 * null se a API não respondeu (aí vale o que ficou salvo no navegador).
 */
export async function mySuggestions(): Promise<Map<number, SuggestionStatus> | null> {
  if (!API_URL) return null
  try {
    const params = new URLSearchParams({ visitor: visitorId() })
    const response = await fetch(`${API_URL}/suggestions/mine?${params}`)
    if (!response.ok) return null
    const rows = (await response.json()) as { trackId: number; status: SuggestionStatus }[]
    // a API é quem sabe: o que foi apagado de lá some daqui também
    try {
      localStorage.setItem(SENT_KEY, JSON.stringify(rows.map((row) => row.trackId)))
    } catch {
      // sem armazenamento
    }
    return new Map(rows.map((row) => [row.trackId, row.status]))
  } catch {
    return null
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

// ---------- Curadoria ----------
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
