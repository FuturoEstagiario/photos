import { useCallback, useEffect, useState } from 'react'
import {
  AdminError,
  approveSuggestion,
  listSuggestions,
  rejectSuggestion,
  type Suggestion,
  type SuggestionStatus,
} from '../../services/suggestionsApi'
import { SUGGESTED_PLAYLIST_URL } from '../../config/playlist'
import './Admin.css'

const KEY_STORAGE = 'photos:admin-key'
const TABS: { id: SuggestionStatus; label: string }[] = [
  { id: 'pending', label: 'Pendentes' },
  { id: 'approved', label: 'Aprovadas' },
  { id: 'rejected', label: 'Recusadas' },
]

const readKey = () => {
  try {
    return localStorage.getItem(KEY_STORAGE) ?? ''
  } catch {
    return ''
  }
}

/** Capa maior que a de 100 px que a Apple manda. */
const bigArt = (url?: string) => url?.replace(/\/\d+x\d+bb\./, '/200x200bb.')

/**
 * Página do Bruno para aprovar ou recusar as músicas sugeridas. Entra com a
 * chave de admin (ADMIN_KEY no Render), que fica guardada só neste navegador.
 */
export default function Admin() {
  const [key, setKey] = useState(readKey)
  const [draft, setDraft] = useState('')
  const [tab, setTab] = useState<SuggestionStatus>('pending')
  const [items, setItems] = useState<Suggestion[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<number | null>(null)

  const load = useCallback(async () => {
    if (!key) return
    setError('')
    try {
      setItems(await listSuggestions(key, tab))
    } catch (e) {
      setItems(null)
      if (e instanceof AdminError && e.status === 401) {
        setError('Chave errada.')
        setKey('')
        try {
          localStorage.removeItem(KEY_STORAGE)
        } catch {
          // ignore
        }
      } else if (e instanceof AdminError && e.status === 503) {
        setError('Admin desligado: falta a variável ADMIN_KEY no Render.')
      } else {
        setError('Não deu para carregar. A API pode estar acordando: tente de novo em 1 minuto.')
      }
    }
  }, [key, tab])

  useEffect(() => {
    void load()
  }, [load])

  const login = (event: React.FormEvent) => {
    event.preventDefault()
    const value = draft.trim()
    if (!value) return
    try {
      localStorage.setItem(KEY_STORAGE, value)
    } catch {
      // vale só nesta visita
    }
    setKey(value)
    setDraft('')
  }

  const decide = async (song: Suggestion, approve: boolean) => {
    setBusy(song.trackId)
    try {
      await (approve ? approveSuggestion(key, song.trackId) : rejectSuggestion(key, song.trackId))
      setItems((list) => list?.filter((s) => s.trackId !== song.trackId) ?? null)
    } catch {
      setError('Não deu para salvar. Tente de novo.')
    } finally {
      setBusy(null)
    }
  }

  if (!key) {
    return (
      <main className="admin admin--login">
        <form className="admin__login" onSubmit={login}>
          <h1>photos · admin</h1>
          <p>Sugestões de música dos visitantes.</p>
          <input
            type="password"
            autoComplete="current-password"
            placeholder="Chave de admin"
            aria-label="Chave de admin"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit">Entrar</button>
          {error && <p className="admin__error">{error}</p>}
        </form>
      </main>
    )
  }

  return (
    <main className="admin">
      <header className="admin__header">
        <h1>Sugestões de música</h1>
        <a href="#">← voltar ao site</a>
      </header>

      <nav className="admin__tabs" aria-label="Status">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={tab === t.id ? 'is-active' : ''}
            aria-pressed={tab === t.id}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
        <button type="button" className="admin__refresh" onClick={() => void load()}>
          Atualizar
        </button>
      </nav>

      {tab === 'approved' && (
        <p className="admin__note">
          Adicione as aprovadas na sua playlist de sugeridas no Apple Music pelo botão “Abrir no
          Apple Music”.
          {!SUGGESTED_PLAYLIST_URL &&
            ' Depois me mande o link dessa playlist para ele aparecer no player do site.'}
        </p>
      )}

      {error && <p className="admin__error">{error}</p>}
      {items === null && !error && <p className="admin__empty">Carregando…</p>}
      {items?.length === 0 && (
        <p className="admin__empty">
          {tab === 'pending' ? 'Nenhuma sugestão esperando.' : 'Nada por aqui ainda.'}
        </p>
      )}

      <ul className="admin__list">
        {items?.map((song) => (
          <li key={song.trackId} className="admin__item">
            {song.artworkUrl ? (
              <img src={bigArt(song.artworkUrl)} alt="" width={72} height={72} />
            ) : (
              <span className="admin__art" aria-hidden>
                ♪
              </span>
            )}
            <div className="admin__info">
              <strong>
                {song.trackName}
                {song.explicit && <abbr title="Explícita"> E</abbr>}
              </strong>
              <span>{song.artistName}</span>
              <span className="admin__votes">
                {song.votes} {song.votes === 1 ? 'pessoa sugeriu' : 'pessoas sugeriram'}
              </span>
              {song.previewUrl && <audio controls preload="none" src={song.previewUrl} />}
            </div>
            <div className="admin__actions">
              {song.trackViewUrl && (
                <a href={song.trackViewUrl} target="_blank" rel="noreferrer">
                  Abrir no Apple Music ↗
                </a>
              )}
              {tab !== 'approved' && (
                <button
                  type="button"
                  className="admin__approve"
                  disabled={busy === song.trackId}
                  onClick={() => void decide(song, true)}
                >
                  Aprovar
                </button>
              )}
              {tab !== 'rejected' && (
                <button
                  type="button"
                  className="admin__reject"
                  disabled={busy === song.trackId}
                  onClick={() => void decide(song, false)}
                >
                  Recusar
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </main>
  )
}
