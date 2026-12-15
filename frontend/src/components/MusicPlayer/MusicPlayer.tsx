import { useEffect, useRef, useState } from 'react'
import type { Track } from '../../services/itunes'
import { APPLE_MUSIC_PLAYLIST_URL } from '../../config/playlist'
import {
  CloseIcon,
  MutedIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PlaylistIcon,
  PrevIcon,
  VolumeIcon,
} from '../Icons/Icons'
import ElasticSlider from '../ElasticSlider/ElasticSlider'
import './MusicPlayer.css'

type Props = {
  tracks: Track[]
  /** Faixa atual */
  index: number | null
  playing: boolean
  muted: boolean
  onToggleMute: () => void
  /** Volume do controle deslizante (0 a 1). */
  volume: number
  onVolume: (value: number) => void
  onSelect: (index: number) => void
  onNext: () => void
  onPrevious: () => void
  onPlayPause: () => void
  /** Onde a música está (para o anel de progresso em volta da capa). */
  getProgress: () => { position: number; duration: number }
}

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
}: Props) {
  const [open, setOpen] = useState(false)
  const [intro, setIntro] = useState(true)
  useEffect(() => {
    const timer = window.setTimeout(() => setIntro(false), 3600)
    return () => window.clearTimeout(timer)
  }, [])
  const track = index !== null ? tracks[index] : null

  // Anel em volta da capa: quanto da música (prévia de 30 s) já tocou.
  const [progress, setProgress] = useState(0)
  useEffect(() => {
    const tick = () => {
      const { position, duration } = getProgress()
      setProgress(duration ? Math.min(1, position / duration) : 0)
    }
    tick()
    const timer = window.setInterval(tick, 250)
    return () => window.clearInterval(timer)
  }, [getProgress, index])
  const listRef = useRef<HTMLUListElement>(null)

  // Ao abrir a lista, a música que está tocando aparece no meio dela.
  useEffect(() => {
    if (!open) return
    const current = listRef.current?.querySelector<HTMLElement>('.is-current')
    current?.scrollIntoView({ block: 'center' })
  }, [open])

  // Volume: no computador o controle aparece ao passar o mouse; no celular, o
  // primeiro toque no alto-falante abre o controle (o segundo liga/desliga o som)
  // e ele fecha sozinho depois de alguns segundos parado.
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

  return (
    <div
      className={`music-player ${intro ? 'is-intro' : ''} ${open ? 'is-open' : ''} ${playing && !muted ? 'is-playing' : ''}`}
    >
      <div className="music-player__panel" aria-hidden={!open}>
        <div className="music-player__head">
          <span>Playlist</span>
          <span className="music-player__count">
            {tracks.length} {tracks.length === 1 ? 'música' : 'músicas'}
          </span>
        </div>
        <ul className="music-player__list" ref={listRef}>
          {tracks.map((track, i) => {
            const current = i === index
            return (
              <li key={track.previewUrl}>
                <button
                  type="button"
                  className={`music-player__track ${current ? 'is-current' : ''}`}
                  onClick={() => onSelect(i)}
                  aria-current={current}
                >
                  {track.artworkUrl100 ? (
                    <img src={track.artworkUrl100} alt="" width={46} height={46} />
                  ) : (
                    <span className="music-player__art" aria-hidden>
                      ♪
                    </span>
                  )}
                  <span className="music-player__meta">
                    <span className="music-player__name">{track.trackName}</span>
                    <span className="music-player__artist">{track.artistName}</span>
                  </span>
                  {current && playing && !muted && (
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
        <a
          className="music-player__apple"
          href={APPLE_MUSIC_PLAYLIST_URL}
          target="_blank"
          rel="noreferrer"
        >
          Ouvir a playlist completa no Apple Music ↗
        </a>
      </div>

      <div className="music-player__buttons">
        {/* Capa da música, com um anel fino mostrando o progresso. Toque abre a lista. */}
        <button
          type="button"
          className="music-player__cover"
          onClick={() => setOpen((value) => !value)}
          aria-label={track ? `${track.trackName} · ${track.artistName}` : 'Música'}
          title={track ? `${track.trackName} · ${track.artistName}` : undefined}
        >
          {track?.artworkUrl100 ? (
            <img src={track.artworkUrl100} alt="" width={46} height={46} />
          ) : (
            <span aria-hidden>♪</span>
          )}
          {/* contorno da capa que vai se preenchendo com o progresso da música */}
          <svg viewBox="0 0 44 44" aria-hidden>
            <rect className="music-player__ring-track" x="1" y="1" width="42" height="42" rx="11" />
            <rect
              className="music-player__ring"
              x="1"
              y="1"
              width="42"
              height="42"
              rx="11"
              pathLength={1}
              style={{ strokeDashoffset: 1 - progress }}
            />
          </svg>
        </button>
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
          className="music-player__button"
          onClick={onPlayPause}
          aria-label={playing && !muted ? 'Pausar' : 'Tocar'}
          title={playing && !muted ? 'Pausar' : 'Tocar'}
        >
          {playing && !muted ? <PauseIcon size={22} /> : <PlayIcon size={22} />}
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
        <div className={`music-player__volume ${volumeOpen ? 'is-open' : ''}`}>
          <button
            type="button"
            className="music-player__button"
            onClick={onSpeaker}
            aria-pressed={muted}
            aria-label={muted ? 'Ligar música' : 'Desligar música'}
            title={muted ? 'Ligar som' : 'Desligar som'}
          >
            {muted || volume === 0 ? <MutedIcon size={22} /> : <VolumeIcon size={22} />}
          </button>
          <span className="music-player__slider">
            <ElasticSlider
              orientation="vertical"
              value={muted ? 0 : Math.round(volume * 100)}
              startingValue={0}
              maxValue={100}
              onChange={(v) => {
                onVolume(v / 100)
                keepOpen()
              }}
              valuePosition="none"
              thickness={5}
              activeThickness={10}
              restOpacity={0.75}
              maxStretch={24}
              wheel
              trackColor="rgb(255 255 255 / 0.16)"
              rangeColor="rgb(255 255 255 / 0.85)"
              ariaLabel="Volume"
            />
          </span>
        </div>
        <span className="music-player__divider" aria-hidden />
        <button
          type="button"
          className={`music-player__button ${open ? 'is-active' : ''}`}
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-label={open ? 'Fechar lista de músicas' : 'Abrir lista de músicas'}
          title="Músicas"
        >
          {open ? <CloseIcon size={22} /> : <PlaylistIcon size={22} />}
        </button>
      </div>
    </div>
  )
}
