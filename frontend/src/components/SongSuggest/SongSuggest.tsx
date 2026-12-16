import { useEffect, useRef, useState } from 'react'
import { searchSongs, suggestSong, type SongResult } from '../../services/suggestionsApi'
import { showToast } from '../Toast/Toast'
import './SongSuggest.css'

type Props = {
  /** Volta para a playlist. */
  onBack: () => void
}

/**
 * Busca no catálogo da Apple Music e envia a sugestão para a API. Ao enviar,
 * só avisa "Sugestão enviada!"; quando o Bruno aprovar, quem sugeriu recebe o
 * aviso de aprovada na próxima visita.
 */
export function SongSuggest({ onBack }: Props) {
  const [term, setTerm] = useState('')
  const [results, setResults] = useState<SongResult[]>([])
  const [state, setState] = useState<'idle' | 'loading' | 'empty' | 'error'>('idle')
  const [sent, setSent] = useState<Set<number>>(() => new Set())
  const [sending, setSending] = useState<number | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true })
  }, [])

  // busca enquanto digita (espera a pessoa parar 350 ms)
  useEffect(() => {
    const query = term.trim()
    if (query.length < 2) {
      setResults([])
      setState('idle')
      return
    }
    let cancelled = false
    setState('loading')
    const timer = window.setTimeout(() => {
      searchSongs(query)
        .then((found) => {
          if (cancelled) return
          setResults(found)
          setState(found.length ? 'idle' : 'empty')
        })
        .catch(() => !cancelled && setState('error'))
    }, 350)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [term])

  const send = async (song: SongResult) => {
    if (sending !== null || sent.has(song.trackId)) return
    setSending(song.trackId)
    const outcome = await suggestSong(song.trackId)
    setSending(null)
    if (outcome === 'sent') {
      setSent((s) => new Set(s).add(song.trackId))
      showToast('Sugestão enviada!', song.artworkUrl100)
    } else if (outcome === 'limit') {
      showToast('Muitas sugestões seguidas. Tente de novo daqui a pouco.')
    } else {
      showToast('Não deu para enviar agora. Tente de novo.')
    }
  }

  return (
    <div className="song-suggest">
      <div className="song-suggest__bar">
        <button
          type="button"
          className="song-suggest__back"
          onClick={onBack}
          aria-label="Voltar para a playlist"
        >
          ‹
        </button>
        <input
          ref={inputRef}
          className="song-suggest__input"
          type="search"
          inputMode="search"
          enterKeyHint="search"
          placeholder="Buscar música ou artista"
          aria-label="Buscar música ou artista no Apple Music"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
      </div>

      <ul className="song-suggest__list">
        {results.map((song) => {
          const done = sent.has(song.trackId)
          return (
            <li key={song.trackId}>
              <button
                type="button"
                className={`song-suggest__item ${done ? 'is-sent' : ''}`}
                onClick={() => send(song)}
                disabled={sending === song.trackId}
                aria-label={`${done ? 'Sugerida' : 'Sugerir'}: ${song.trackName}, ${song.artistName}`}
              >
                {song.artworkUrl100 ? (
                  <img src={song.artworkUrl100} alt="" width={40} height={40} loading="lazy" />
                ) : (
                  <span className="song-suggest__art" aria-hidden>
                    ♪
                  </span>
                )}
                <span className="song-suggest__meta">
                  <span className="song-suggest__name">
                    {song.trackName}
                    {song.trackExplicitness === 'explicit' && (
                      <abbr className="song-suggest__explicit" title="Explícita">
                        E
                      </abbr>
                    )}
                  </span>
                  <span className="song-suggest__artist">{song.artistName}</span>
                </span>
                <span className="song-suggest__action" aria-hidden>
                  {sending === song.trackId ? '…' : done ? '✓' : '+'}
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      {state !== 'idle' && (
        <p className="song-suggest__state">
          {state === 'loading'
            ? 'Buscando…'
            : state === 'empty'
              ? 'Nenhuma música encontrada.'
              : 'Não deu para buscar agora.'}
        </p>
      )}
      {state === 'idle' && results.length === 0 && (
        <p className="song-suggest__state">Digite o nome de uma música para sugerir.</p>
      )}
    </div>
  )
}
