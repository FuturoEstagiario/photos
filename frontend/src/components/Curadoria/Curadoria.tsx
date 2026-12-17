import { useCallback, useEffect, useState } from 'react'
import type { SuggestionStatus } from '../../services/suggestionsApi'
import {
  CuradoriaError,
  approveSuggestion,
  listSuggestions,
  rejectSuggestion,
  type Suggestion,
} from './api'
import { SUGGESTED_PLAYLIST_URL } from '../../config/playlist'
import { PhotosPanel } from './PhotosPanel'
import './Curadoria.css'

const KEY_STORAGE = 'photos:curadoria'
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
 * chave de curadoria (ADMIN_KEY no Render), que fica guardada só neste navegador.
 */
const when = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

export default function Curadoria() {
  const [key, setKey] = useState(readKey)
  const [draft, setDraft] = useState('')
  const [section, setSection] = useState<'musicas' | 'fotos'>('musicas')
  const [tab, setTab] = useState<SuggestionStatus>('pending')
  const [items, setItems] = useState<Suggestion[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<number | null>(null)

  // Chave errada (401) ou servidor sem chave (503): volta para o login.
  const onAuthError = useCallback((status: number) => {
    setError(status === 401 ? 'Chave errada.' : 'Desligado: falta a chave no servidor.')
    if (status === 401) {
      setKey('')
      try {
        localStorage.removeItem(KEY_STORAGE)
      } catch {
        // ignore
      }
    }
  }, [])

  const load = useCallback(async () => {
    if (!key || section !== 'musicas') return
    setError('')
    try {
      setItems(await listSuggestions(key, tab))
    } catch (e) {
      setItems(null)
      if (e instanceof CuradoriaError && e.status === 401) {
        setError('Chave errada.')
        setKey('')
        try {
          localStorage.removeItem(KEY_STORAGE)
        } catch {
          // ignore
        }
      } else if (e instanceof CuradoriaError && e.status === 503) {
        setError('Desligado: falta a chave no servidor.')
      } else {
        setError('Não deu para carregar. A API pode estar acordando: tente de novo em 1 minuto.')
      }
    }
  }, [key, tab, section])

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
      <main className="curadoria curadoria--login">
        <form className="curadoria__login" onSubmit={login}>
          <h1>photos</h1>
          <p>Fotos e sugestões de música.</p>
          <input
            type="password"
            autoComplete="current-password"
            placeholder="Chave"
            aria-label="Chave"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit">Entrar</button>
          {error && <p className="curadoria__error">{error}</p>}
        </form>
      </main>
    )
  }

  return (
    <main className="curadoria">
      <header className="curadoria__header">
        <nav className="curadoria__sections" aria-label="Seção">
          {(
            [
              ['musicas', 'Músicas'],
              ['fotos', 'Fotos'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={section === id ? 'is-active' : ''}
              aria-pressed={section === id}
              onClick={() => setSection(id)}
            >
              {label}
            </button>
          ))}
        </nav>
        <a href="#">← voltar ao site</a>
      </header>

      {section === 'fotos' ? (
        <PhotosPanel apiKey={key} onAuthError={onAuthError} />
      ) : (
        <>
          <nav className="curadoria__tabs" aria-label="Status">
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
            <button type="button" className="curadoria__refresh" onClick={() => void load()}>
              Atualizar
            </button>
          </nav>

          {tab === 'approved' && (
            <p className="curadoria__note">
              Adicione as aprovadas na sua playlist de sugeridas no Apple Music pelo botão “Abrir no
              Apple Music”.
              {!SUGGESTED_PLAYLIST_URL &&
                ' Depois me mande o link dessa playlist para ele aparecer no player do site.'}
            </p>
          )}

          {error && <p className="curadoria__error">{error}</p>}
          {items === null && !error && <p className="curadoria__empty">Carregando…</p>}
          {items?.length === 0 && (
            <p className="curadoria__empty">
              {tab === 'pending' ? 'Nenhuma sugestão esperando.' : 'Nada por aqui ainda.'}
            </p>
          )}

          <ul className="curadoria__list">
            {items?.map((song) => (
              <li key={song.trackId} className="curadoria__item">
                {song.artworkUrl ? (
                  <img src={bigArt(song.artworkUrl)} alt="" width={72} height={72} />
                ) : (
                  <span className="curadoria__art" aria-hidden>
                    ♪
                  </span>
                )}
                <div className="curadoria__info">
                  <strong>
                    {song.trackName}
                    {song.explicit && <abbr title="Explícita"> E</abbr>}
                  </strong>
                  <span>{song.artistName}</span>
                  <details className="curadoria__voters">
                    <summary className="curadoria__votes">
                      {song.votes} {song.votes === 1 ? 'pessoa sugeriu' : 'pessoas sugeriram'}
                    </summary>
                    <ul>
                      {song.voters?.map((voter, k) => (
                        <li key={k}>
                          <time dateTime={voter.at}>{when.format(new Date(voter.at))}</time>
                          {voter.ipv4 && <code>IPv4 {voter.ipv4}</code>}
                          {voter.ipv6 && <code>IPv6 {voter.ipv6}</code>}
                          {!voter.ipv4 && !voter.ipv6 && (
                            <em className="curadoria__no-ip">IP não guardado (sugestão antiga)</em>
                          )}
                        </li>
                      ))}
                    </ul>
                  </details>
                  {song.previewUrl && <audio controls preload="none" src={song.previewUrl} />}
                </div>
                <div className="curadoria__actions">
                  {song.trackViewUrl && (
                    <a href={song.trackViewUrl} target="_blank" rel="noreferrer">
                      Abrir no Apple Music ↗
                    </a>
                  )}
                  {tab !== 'approved' && (
                    <button
                      type="button"
                      className="curadoria__approve"
                      disabled={busy === song.trackId}
                      onClick={() => void decide(song, true)}
                    >
                      Aprovar
                    </button>
                  )}
                  {tab !== 'rejected' && (
                    <button
                      type="button"
                      className="curadoria__reject"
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
        </>
      )}
    </main>
  )
}
