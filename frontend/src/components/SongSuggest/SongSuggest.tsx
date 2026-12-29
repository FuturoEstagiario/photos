import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  loadSentIds,
  mySuggestions,
  searchSongs,
  suggestSong,
  type SongResult,
  type SuggestionStatus,
} from '../../services/suggestionsApi'
import { showToast } from '../Toast/Toast'
import './SongSuggest.css'

type Props = {
  /** Volta para a playlist. */
  onBack: () => void
  /** Uma prévia começou (true) ou parou (false): a música de fundo pausa enquanto isso. */
  onPreview?: (active: boolean) => void
  /** Volume do site (0 a 1, já na curva do controle): a prévia toca nele. */
  volume?: number
}

/**
 * No iPhone/iPad o navegador ignora `audio.volume`; lá a prévia passa por um
 * controle de volume da Web Audio (o mesmo jeito que a música de fundo usa).
 */
const ignoresVolume = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

/**
 * Busca no catálogo da Apple Music e envia a sugestão para a API. Ao enviar,
 * só avisa "Sugestão enviada!"; quando o Bruno aprovar, quem sugeriu recebe o
 * aviso de aprovada na próxima visita. Tocar na capa toca a prévia de 30 s.
 */
export function SongSuggest({ onBack, onPreview, volume = 1 }: Props) {
  const [term, setTerm] = useState('')
  const [results, setResults] = useState<SongResult[]>([])
  const [state, setState] = useState<'idle' | 'loading' | 'empty' | 'error'>('idle')
  // já sugeridas por este navegador: primeiro o que ficou salvo aqui, depois a API confirma
  const [mine, setMine] = useState<Map<number, SuggestionStatus>>(
    () => new Map([...loadSentIds()].map((id) => [id, 'pending' as const])),
  )
  const [sending, setSending] = useState<number | null>(null)
  const sent = useRef(new Set<number>())
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    let cancelled = false
    mySuggestions().then((fromApi) => {
      if (cancelled || !fromApi) return
      // mantém o que foi enviado agora há pouco, caso a resposta tenha chegado antes
      setMine((local) => {
        const merged = new Map(fromApi)
        local.forEach((status, id) => sent.current.has(id) && merged.set(id, status))
        return merged
      })
    })
    return () => {
      cancelled = true
    }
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

  // ---------- prévia de 30 s ----------
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [previewing, setPreviewing] = useState<number | null>(null)
  const [previewProgress, setPreviewProgress] = useState(0)
  const onPreviewRef = useRef(onPreview)
  useEffect(() => {
    onPreviewRef.current = onPreview
  })
  // Volume da prévia = volume do site, e acompanha se mexerem no controle.
  const volumeRef = useRef(volume)
  const gainRef = useRef<{ ctx: AudioContext; gain: GainNode } | null>(null)
  const applyVolume = (audio: HTMLAudioElement | null) => {
    const v = Math.min(1, Math.max(0, volumeRef.current))
    if (gainRef.current) gainRef.current.gain.gain.value = v
    if (audio) audio.volume = v
  }
  useEffect(() => {
    volumeRef.current = volume
    applyVolume(audioRef.current)
  }, [volume])
  // fechou a busca: libera o controle de volume do iPhone
  useEffect(() => () => void gainRef.current?.ctx.close().catch(() => {}), [])

  const stopPreview = () => {
    const audio = audioRef.current
    if (!audio) return
    audio.pause()
    audio.removeAttribute('src')
    audioRef.current = null
    setPreviewing(null)
    setPreviewProgress(0)
    onPreviewRef.current?.(false)
  }
  const stopRef = useRef(stopPreview)
  useEffect(() => {
    stopRef.current = stopPreview
  })
  // fechou a busca (ou o painel): para a prévia e a música de fundo volta
  useEffect(() => () => stopRef.current(), [])

  const togglePreview = (song: SongResult) => {
    if (previewing === song.trackId) {
      stopPreview()
      return
    }
    if (!song.previewUrl) {
      showToast('Essa música não tem prévia.')
      return
    }
    const wasPlaying = audioRef.current !== null
    audioRef.current?.pause()
    const audio = new Audio()
    if (ignoresVolume()) {
      // Web Audio: precisa ser criada aqui, no toque (o iPhone exige)
      try {
        gainRef.current ??= (() => {
          const ctx = new AudioContext()
          const gain = ctx.createGain()
          gain.connect(ctx.destination)
          return { ctx, gain }
        })()
        void gainRef.current.ctx.resume()
        audio.crossOrigin = 'anonymous' // sem isso a Web Audio recebe silêncio
        gainRef.current.ctx.createMediaElementSource(audio).connect(gainRef.current.gain)
      } catch {
        // sem Web Audio: toca no volume do aparelho
      }
    }
    audio.src = song.previewUrl
    audioRef.current = audio
    applyVolume(audio)
    audio.ontimeupdate = () => setPreviewProgress(audio.currentTime / (audio.duration || 30))
    audio.onended = () => audioRef.current === audio && stopPreview()
    audio.onerror = () => {
      if (audioRef.current !== audio) return
      stopPreview()
      showToast('Não deu para tocar a prévia.')
    }
    setPreviewing(song.trackId)
    setPreviewProgress(0)
    if (!wasPlaying) onPreviewRef.current?.(true)
    audio.play().catch(() => audioRef.current === audio && stopPreview())
  }

  // ---------- enviar ----------
  const send = async (song: SongResult) => {
    if (sending !== null) return
    if (mine.has(song.trackId)) {
      showToast(
        mine.get(song.trackId) === 'approved'
          ? 'Essa música já foi aprovada!'
          : 'Você já sugeriu essa música.',
        song.artworkUrl100,
      )
      return
    }
    setSending(song.trackId)
    const outcome = await suggestSong(song.trackId)
    setSending(null)
    if (outcome === 'sent' || outcome === 'already') {
      sent.current.add(song.trackId)
      setMine((m) => new Map(m).set(song.trackId, 'pending'))
      showToast(
        outcome === 'sent' ? 'Sugestão enviada!' : 'Você já sugeriu essa música.',
        song.artworkUrl100,
      )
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
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="Buscar música ou artista"
          aria-label="Buscar música ou artista no Apple Music"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          onKeyDown={(e) => {
            // "Buscar" no teclado do celular: só fecha o teclado para ver a lista
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
      </div>

      <ul
        className="song-suggest__list"
        // arrastou a lista com o dedo: fecha o teclado para ver mais resultados
        onTouchMove={() => inputRef.current?.blur()}
      >
        {results.map((song) => {
          const status = mine.get(song.trackId)
          const done = status !== undefined
          const playingThis = previewing === song.trackId
          return (
            <li key={song.trackId} className={`song-suggest__item ${done ? 'is-sent' : ''}`}>
              <button
                type="button"
                className={`song-suggest__preview ${playingThis ? 'is-playing' : ''}`}
                onClick={() => togglePreview(song)}
                aria-label={`${playingThis ? 'Parar' : 'Ouvir'} prévia: ${song.trackName}`}
                style={{ '--p': playingThis ? previewProgress : 0 } as CSSProperties}
              >
                {song.artworkUrl100 ? (
                  <img src={song.artworkUrl100} alt="" width={44} height={44} loading="lazy" />
                ) : (
                  <span className="song-suggest__art" aria-hidden>
                    ♪
                  </span>
                )}
                <span className="song-suggest__play" aria-hidden>
                  {playingThis ? (
                    <svg viewBox="0 0 16 16">
                      <rect x="3.5" y="3" width="3" height="10" rx="1" />
                      <rect x="9.5" y="3" width="3" height="10" rx="1" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 16 16">
                      <path d="M5 3.2v9.6a.6.6 0 0 0 .9.5l7.6-4.8a.6.6 0 0 0 0-1L5.9 2.7a.6.6 0 0 0-.9.5Z" />
                    </svg>
                  )}
                </span>
              </button>
              <span className="song-suggest__meta">
                <span className="song-suggest__name">
                  {song.trackName}
                  {song.trackExplicitness === 'explicit' && (
                    <abbr className="song-suggest__explicit" title="Explícita">
                      E
                    </abbr>
                  )}
                </span>
                <span className="song-suggest__artist">
                  {status === 'approved' ? 'Aprovada · ' : done ? 'Você já sugeriu · ' : ''}
                  {song.artistName}
                </span>
              </span>
              <button
                type="button"
                className="song-suggest__action"
                onClick={() => send(song)}
                disabled={sending === song.trackId}
                aria-label={`${done ? 'Já sugerida' : 'Sugerir'}: ${song.trackName}, ${song.artistName}`}
              >
                {sending === song.trackId ? '…' : done ? '✓' : '+'}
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
        <p className="song-suggest__state">
          Busque uma música para sugerir. Toque na capa para ouvir a prévia.
        </p>
      )}
    </div>
  )
}
