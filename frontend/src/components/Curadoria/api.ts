// Chamadas da página escondida (aprovar sugestões). Ficam separadas das do
// site para só serem baixadas quando a página abre.
import { API_URL } from '../../services/likesApi'
import type { SuggestionStatus } from '../../services/suggestionsApi'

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
