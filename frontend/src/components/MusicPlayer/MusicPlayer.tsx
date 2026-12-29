import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Track } from '../../services/itunes'
import { APPLE_MUSIC_PLAYLIST_URL, SUGGESTED_PLAYLIST_URL } from '../../config/playlist'
import { SongSuggest } from '../SongSuggest/SongSuggest'
import { API_URL } from '../../services/likesApi'
import {
  CloseIcon,
  MutedIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PlaylistIcon,
  PrevIcon,
  VolumeIcon,
  VolumeLowIcon,
} from '../Icons/Icons'
import ElasticSlider from '../ElasticSlider/ElasticSlider'
import './MusicPlayer.css'

// ---------- Player ----------
// Computador: cartão no estilo do demo "Player" do Elastic Slider (React Bits):
// capa, nome, barra da música, anterior/tocar/próxima e volume elástico, em
// três tamanhos (P, M, G). Celular: a pílula minimalista do começo do projeto.
type Size = 'p' | 'm' | 'g'
const SIZE_KEY = 'photos:player-size'
/** Cada tamanho tem uma largura ideal e uma mínima (px): em telas menores ele
 * encolhe até a mínima para caber ao lado da foto; a capa acompanha. */
const SIZE_SPEC: Record<Size, { max: number; min: number; art: number }> = {
  p: { max: 360, min: 320, art: 104 },
  m: { max: 460, min: 380, art: 120 },
  g: { max: 580, min: 430, art: 150 },
}
const WIDTHS: Record<Size, number> = { p: 320, m: 380, g: 430 } // mínimas
const SIZES: Size[] = ['p', 'm', 'g']

const loadSize = (): Size => {
  try {
    const saved = localStorage.getItem(SIZE_KEY)
    return saved === 'p' || saved === 'm' || saved === 'g' ? saved : 'm'
  } catch {
    return 'm'
  }
}

/** Capa em boa resolução (a iTunes API aceita outros tamanhos na URL). */
const artwork = (url: string, px: number) => {
  const side = Math.min(600, Math.ceil((px * 2) / 100) * 100)
  return url.replace(/\/\d+x\d+bb\./, `/${side}x${side}bb.`)
}

const clock = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

type Props = {
  tracks: Track[]
  /** Faixa atual */
  index: number | null
  playing: boolean
  muted: boolean
  onToggleMute: () => void
  /** Volume do controle deslizante (0 a 1). */
  volume: number
  /** Mudou o volume. `resume`: se o som estava desligado, liga de novo. */
  onVolume: (value: number, resume?: boolean) => void
  onSelect: (index: number) => void
  onNext: () => void
  onPrevious: () => void
  onPlayPause: () => void
  /** Onde a música está (para a barra de progresso). */
  getProgress: () => { position: number; duration: number }
  /** Pula para um ponto da música (segundos). */
  onSeek: (seconds: number) => void
}

// Celulares e tablets (tela de toque, sem mouse) e telas estreitas ou baixas
// usam sempre a pílula minimalista.
const COMPACT_QUERY =
  '(max-width: 900px), (max-height: 520px) and (orientation: landscape), (pointer: coarse) and (hover: none)'

export function MusicPlayer({
  tracks,
  index,
  playing,
  muted,
  onToggleMute,
  volume,
  onVolume,
  onSelect,
  onNext,
  onPrevious,
  onPlayPause,
  getProgress,
  onSeek,
}: Props) {
  const [open, setOpen] = useState(false)
  // painel: playlist ou busca para sugerir uma música
  const [suggesting, setSuggesting] = useState(false)
  useEffect(() => {
    if (!open) setSuggesting(false)
  }, [open])

  // Prévia de uma música na busca: a música de fundo pausa e volta depois.
  const pausedForPreview = useRef(false)
  // Com a prévia tocando, o controle de volume continua mostrando e mudando o
  // volume (que vale para a prévia) sem religar a música de fundo.
  const [previewActive, setPreviewActive] = useState(false)
  const onPreview = (active: boolean) => {
    setPreviewActive(active)
    if (active && playing && !muted) {
      pausedForPreview.current = true
      onPlayPause()
    } else if (!active && pausedForPreview.current) {
      pausedForPreview.current = false
      onPlayPause()
    }
  }

  // Teclado do celular aberto na busca: o painel sobe junto com ele e encolhe
  // para caber no que sobra da tela (no iPhone o teclado cobre a página em vez
  // de encolhê-la, então quem diz a área visível é o visualViewport).
  const [viewport, setViewport] = useState({ keyboard: 0, height: 0 })
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv || !suggesting) {
      setViewport({ keyboard: 0, height: 0 })
      return
    }
    const update = () => {
      const keyboard = Math.round(window.innerHeight - vv.height - vv.offsetTop)
      setViewport({ keyboard: keyboard > 60 ? keyboard : 0, height: Math.round(vv.height) })
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [suggesting])
  const track = index !== null ? tracks[index] : null
  const isPlaying = playing && !muted

  // No celular fica a pílula minimalista; no computador, o cartão.
  const [compact, setCompact] = useState(() => window.matchMedia(COMPACT_QUERY).matches)
  useEffect(() => {
    const mq = window.matchMedia(COMPACT_QUERY)
    const onChange = () => setCompact(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  // Tamanho escolhido (P, M, G), lembrado para a próxima visita.
  const [size, setSize] = useState<Size>(loadSize)
  const chooseSize = (next: Size) => {
    setSize(next)
    try {
      localStorage.setItem(SIZE_KEY, next)
    } catch {
      // sem armazenamento: vale só nesta visita
    }
  }

  // Se o tamanho escolhido não couber ao lado da foto (sem cobrir a foto nem a
  // seta), usa o maior que couber.
  const [room, setRoom] = useState(Infinity)
  useEffect(() => {
    const measure = () => {
      const rects = ['.hero__slide.is-active .hero__photo', '.hero__card', '.hero__arrow--next']
        .map((sel) => document.querySelector(sel)?.getBoundingClientRect())
        .filter((r): r is DOMRect => Boolean(r && r.width))
      const edge = Math.max(0, ...rects.map((r) => r.right))
      setRoom(edge ? window.innerWidth - edge - 32 : Infinity)
    }
    measure()
    const late = window.setTimeout(measure, 800)
    window.addEventListener('resize', measure)
    return () => {
      window.clearTimeout(late)
      window.removeEventListener('resize', measure)
    }
  }, [])
  const fitting = SIZES.filter((s) => WIDTHS[s] <= room)
  const shown: Size = WIDTHS[size] <= room ? size : (fitting.at(-1) ?? 'p')
  // nem o P cabe deitado: vira um cartão em pé, mais estreito
  // nem o P cabe ao lado da foto: fica a pílula minimalista também
  const narrow = WIDTHS.p > room
  const minimal = compact || narrow
  const spec = SIZE_SPEC[shown]
  const cardW = Math.round(Math.min(spec.max, Math.max(spec.min, room)))
  const cardArt = Math.round(spec.art * Math.min(1, Math.max(0.75, cardW / spec.max)))

  const [intro, setIntro] = useState(true)
  useEffect(() => {
    const timer = window.setTimeout(() => setIntro(false), 3600)
    return () => window.clearTimeout(timer)
  }, [])

  // Onde a música está (prévias de 30 s); arrastando a barra, vale o dedo.
  const [progress, setProgress] = useState({ position: 0, duration: 0 })
  const [seeking, setSeeking] = useState<number | null>(null)
  useEffect(() => {
    const tick = () => setProgress(getProgress())
    tick()
    const timer = window.setInterval(tick, 250)
    return () => window.clearInterval(timer)
  }, [getProgress, index])
  const position = seeking ?? progress.position
  const duration = progress.duration || 30

  const listRef = useRef<HTMLUListElement>(null)
  // A lista abre em cima do player e precisa caber entre ele e o topo da tela.
  const barRef = useRef<HTMLDivElement>(null)
  const [barH, setBarH] = useState(72)
  useEffect(() => {
    const el = barRef.current
    if (!el) return
    const observer = new ResizeObserver(() => setBarH(el.offsetHeight))
    observer.observe(el)
    return () => observer.disconnect()
  }, [minimal])
  // Ao abrir a lista, a música que está tocando aparece no meio dela.
  useEffect(() => {
    if (!open) return
    const current = listRef.current?.querySelector<HTMLElement>('.is-current')
    current?.scrollIntoView({ block: 'center' })
  }, [open])

  // Volume da pílula (celular): o primeiro toque no alto-falante abre a barra
  // vertical (o segundo liga/desliga o som), que fecha sozinha depois de parada.
  const [volumeOpen, setVolumeOpen] = useState(false)
  const closeTimer = useRef(0)
  const keepOpen = () => {
    window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => setVolumeOpen(false), 3500)
  }
  useEffect(() => () => window.clearTimeout(closeTimer.current), [])
  const onSpeaker = () => {
    const touch = !window.matchMedia('(hover: hover)').matches
    if (touch && !volumeOpen) {
      setVolumeOpen(true)
      keepOpen()
      return
    }
    if (touch) keepOpen()
    onToggleMute()
  }

  const volumeValue = muted && !previewActive ? 0 : Math.round(volume * 100)
  const listButton = (
    <button
      type="button"
      className={`music-player__button ${open ? 'is-active' : ''}`}
      onClick={() => setOpen((value) => !value)}
      aria-expanded={open}
      aria-label={open ? 'Fechar lista de músicas' : 'Abrir lista de músicas'}
      title="Músicas"
    >
      {open ? <CloseIcon size={minimal ? 20 : 18} /> : <PlaylistIcon size={minimal ? 20 : 18} />}
    </button>
  )

  // ---------- Celular: pílula minimalista ----------
  const pill = (
    <div className="music-player__pill" ref={barRef}>
      <button
        type="button"
        className="music-player__button"
        onClick={onNext}
        aria-label="Próxima música"
        title="Próxima"
      >
        <NextIcon size={20} />
      </button>
      <div className={`music-player__volume ${volumeOpen ? 'is-open' : ''}`}>
        <button
          type="button"
          className="music-player__button"
          onClick={onSpeaker}
          aria-pressed={muted}
          aria-label={muted ? 'Ligar música' : 'Desligar música'}
          title={muted ? 'Ligar som' : 'Desligar som'}
        >
          {(muted && !previewActive) || volume === 0 ? (
            <MutedIcon size={20} />
          ) : (
            <VolumeIcon size={20} />
          )}
        </button>
        <span className="music-player__slider">
          <ElasticSlider
            orientation="vertical"
            value={volumeValue}
            startingValue={0}
            maxValue={100}
            onChange={(v) => {
              onVolume(v / 100, !previewActive)
              keepOpen()
            }}
            valuePosition="none"
            thickness={5}
            activeThickness={10}
            restOpacity={0.75}
            maxStretch={24}
            trackColor="rgb(255 255 255 / 0.16)"
            rangeColor="rgb(255 255 255 / 0.85)"
            ariaLabel="Volume"
          />
        </span>
      </div>
      <span className="music-player__divider" aria-hidden />
      {listButton}
    </div>
  )

  // ---------- Computador: cartão do Elastic Slider ----------
  const line = {
    valuePosition: 'none' as const,
    thickness: 5,
    activeThickness: 9,
    restOpacity: 0.75,
    maxStretch: 30,
    trackColor: 'rgb(255 255 255 / 0.14)',
    rangeColor: 'rgb(255 255 255 / 0.85)',
    iconColor: 'rgb(255 255 255 / 0.55)',
    style: { width: '100%' },
  }
  const artPx = narrow ? 52 : cardArt
  const card = (
    <div
      className={`music-player__card is-${narrow ? 'xs' : shown}`}
      ref={barRef}
      style={narrow ? undefined : ({ width: cardW, '--art': `${cardArt}px` } as CSSProperties)}
    >
      <button
        type="button"
        className="music-player__cover"
        onClick={() => setOpen((value) => !value)}
        aria-label={track ? `${track.trackName} · ${track.artistName}` : 'Música'}
        title="Músicas"
      >
        {track?.artworkUrl100 ? (
          <img src={artwork(track.artworkUrl100, artPx)} alt="" />
        ) : (
          <span aria-hidden>♪</span>
        )}
      </button>

      <div className="music-player__info">
        <strong>{track?.trackName ?? 'Carregando…'}</strong>
        <span>{track?.artistName ?? ''}</span>
      </div>

      <div className="music-player__tools">
        <div className="music-player__sizes" role="radiogroup" aria-label="Tamanho do player">
          {SIZES.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={size === s}
              className={shown === s ? 'is-active' : ''}
              disabled={WIDTHS[s] > room && s !== 'p'}
              onClick={() => chooseSize(s)}
              title={WIDTHS[s] > room ? 'Não cabe nesta tela' : undefined}
            >
              {s.toUpperCase()}
            </button>
          ))}
        </div>
        {listButton}
      </div>

      <div className="music-player__seek">
        <ElasticSlider
          {...line}
          value={Math.min(position, duration)}
          startingValue={0}
          maxValue={duration}
          onChange={(v) => setSeeking(v)}
          onChangeEnd={(v) => {
            onSeek(v)
            // já mostra o ponto novo: esperar a próxima leitura (0,25 s) fazia a
            // barra voltar para onde a música estava e depois pular de novo
            setProgress(getProgress())
            setSeeking(null)
          }}
          formatValue={clock}
          ariaLabel="Posição da música"
        />
        <div className="music-player__times">
          <span>{clock(position)}</span>
          <span>−{clock(duration - position)}</span>
        </div>
      </div>

      <div className="music-player__transport">
        <button
          type="button"
          className="music-player__button"
          onClick={onPrevious}
          aria-label="Música anterior"
          title="Anterior"
        >
          <PrevIcon size={22} />
        </button>
        <button
          type="button"
          className="music-player__button is-raised"
          onClick={onPlayPause}
          aria-label={isPlaying ? 'Pausar' : 'Tocar'}
          title={isPlaying ? 'Pausar' : 'Tocar'}
        >
          {isPlaying ? <PauseIcon size={22} /> : <PlayIcon size={22} />}
        </button>
        <button
          type="button"
          className="music-player__button"
          onClick={onNext}
          aria-label="Próxima música"
          title="Próxima"
        >
          <NextIcon size={22} />
        </button>
      </div>

      <div className="music-player__vol">
        <ElasticSlider
          {...line}
          value={volumeValue}
          startingValue={0}
          maxValue={100}
          onChange={(v) => onVolume(v / 100, !previewActive)}
          wheel
          leftIcon={
            (muted && !previewActive) || volume === 0 ? (
              <MutedIcon size={18} />
            ) : (
              <VolumeLowIcon size={18} />
            )
          }
          rightIcon={narrow ? <VolumeIcon size={18} /> : null}
          ariaLabel="Volume"
        />
      </div>
    </div>
  )

  return (
    <div
      className={`music-player ${intro ? 'is-intro' : ''} ${open ? 'is-open' : ''} ${isPlaying ? 'is-playing' : ''}`}
      style={viewport.keyboard ? { bottom: `calc(1rem + ${viewport.keyboard}px)` } : undefined}
    >
      <div
        className="music-player__panel"
        aria-hidden={!open}
        style={{
          maxHeight: viewport.height
            ? `${Math.max(140, Math.min(440, viewport.height - barH - 16 - 12 - 16))}px`
            : `min(440px, calc(100svh - ${barH + 16 + 12 + 64}px))`,
        }}
      >
        {suggesting ? (
          <SongSuggest
            onBack={() => setSuggesting(false)}
            onPreview={onPreview}
            // mesma curva do site (volume²): a prévia toca na altura da música de fundo
            volume={volume * volume}
          />
        ) : (
          <>
            <div className="music-player__head">
              <span>Playlist</span>
              <span className="music-player__count">
                {tracks.length} {tracks.length === 1 ? 'música' : 'músicas'}
              </span>
            </div>
            <ul className="music-player__list" ref={listRef}>
              {tracks.map((item, i) => {
                const current = i === index
                return (
                  <li key={item.previewUrl}>
                    <button
                      type="button"
                      className={`music-player__track ${current ? 'is-current' : ''}`}
                      onClick={() => onSelect(i)}
                      aria-current={current}
                    >
                      {item.artworkUrl100 ? (
                        <img src={item.artworkUrl100} alt="" width={46} height={46} />
                      ) : (
                        <span className="music-player__art" aria-hidden>
                          ♪
                        </span>
                      )}
                      <span className="music-player__meta">
                        <span className="music-player__name">{item.trackName}</span>
                        <span className="music-player__artist">{item.artistName}</span>
                      </span>
                      {current && isPlaying && (
                        <span className="music-player__eq" aria-label="tocando">
                          <i />
                          <i />
                          <i />
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
            <div className="music-player__links">
              <a href={APPLE_MUSIC_PLAYLIST_URL} target="_blank" rel="noreferrer">
                Ouvir a playlist completa no Apple Music ↗
              </a>
              {SUGGESTED_PLAYLIST_URL && (
                <a href={SUGGESTED_PLAYLIST_URL} target="_blank" rel="noreferrer">
                  Músicas sugeridas pelos visitantes ↗
                </a>
              )}
              {API_URL && (
                <button
                  type="button"
                  className="music-player__suggest"
                  onClick={() => setSuggesting(true)}
                >
                  + Sugerir uma música
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {minimal ? pill : card}
    </div>
  )
}
