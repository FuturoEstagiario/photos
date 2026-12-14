import { useEffect, useRef, useState } from 'react'
import type { Track } from '../../services/itunes'
import { APPLE_MUSIC_PLAYLIST_URL } from '../../config/playlist'
import ElasticSlider from '../ElasticSlider/ElasticSlider'
import {
  MutedIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PlaylistIcon,
  PrevIcon,
  VolumeIcon,
  VolumeLowIcon,
} from '../Icons/Icons'
import './MusicCard.css'

type Props = {
  tracks: Track[]
  index: number | null
  playing: boolean
  muted: boolean
  volume: number
  onVolume: (value: number) => void
  onPlayPause: () => void
  onNext: () => void
  onPrevious: () => void
  onSelect: (index: number) => void
  getProgress: () => { position: number; duration: number }
  onSeek: (seconds: number) => void
  className?: string
}

const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Capa maior (a iTunes API entrega 100x100, mas aceita outros tamanhos na URL). */
const artwork = (url?: string) => url?.replace(/\/\d+x\d+bb\./, '/300x300bb.')

/**
 * Player de música no estilo do demo do Elastic Slider (React Bits): capa, nome,
 * barra de progresso elástica com os tempos, anterior / tocar-pausar / próxima e
 * volume elástico. Embaixo, a lista de músicas abre e fecha.
 */
export function MusicCard({
  tracks,
  index,
  playing,
  muted,
  volume,
  onVolume,
  onPlayPause,
  onNext,
  onPrevious,
  onSelect,
  getProgress,
  onSeek,
  className = '',
}: Props) {
  const track = index !== null ? tracks[index] : null
  const [progress, setProgress] = useState({ position: 0, duration: 30 })
  // Enquanto a pessoa arrasta a barra, mostra o ponto escolhido (não o atual).
  const [seekValue, setSeekValue] = useState<number | null>(null)
  const seeking = useRef(false)
  const [listOpen, setListOpen] = useState(false)
  const listRef = useRef<HTMLUListElement>(null)
  const isPlaying = playing && !muted

  // Atualiza a barra de progresso (4 vezes por segundo basta para os números).
  useEffect(() => {
    const tick = () => {
      if (seeking.current) return
      const p = getProgress()
      if (p.duration) setProgress(p)
    }
    tick()
    const timer = window.setInterval(tick, 250)
    return () => window.clearInterval(timer)
  }, [getProgress, index])

  useEffect(() => {
    if (!listOpen) return
    listRef.current?.querySelector<HTMLElement>('.is-current')?.scrollIntoView({ block: 'center' })
  }, [listOpen])

  const position = seekValue ?? progress.position
  const duration = progress.duration || 30

  return (
    <div className={`music-card ${listOpen ? 'is-list-open' : ''} ${className}`}>
      <div className="music-card__top">
        {track?.artworkUrl100 ? (
          <img className="music-card__art" src={artwork(track.artworkUrl100)} alt="" />
        ) : (
          <span className="music-card__art music-card__art--empty" aria-hidden>
            ♪
          </span>
        )}
        <div className="music-card__meta">
          <strong>{track?.trackName ?? 'Carregando…'}</strong>
          <span>{track?.artistName ?? ''}</span>
        </div>
        <div className="music-card__transport">
          <button
            type="button"
            className="music-card__icon"
            onClick={onPrevious}
            aria-label="Música anterior"
          >
            <PrevIcon size={18} />
          </button>
          <button
            type="button"
            className="music-card__icon music-card__icon--raised"
            onClick={onPlayPause}
            aria-label={isPlaying ? 'Pausar' : 'Tocar'}
          >
            {isPlaying ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
          </button>
          <button
            type="button"
            className="music-card__icon"
            onClick={onNext}
            aria-label="Próxima música"
          >
            <NextIcon size={18} />
          </button>
        </div>
      </div>

      <div className="music-card__seek">
        <span className="music-card__time">{clock(position)}</span>
        <ElasticSlider
          value={position}
          startingValue={0}
          maxValue={duration}
          onChange={(v) => {
            seeking.current = true
            setSeekValue(v)
          }}
          onChangeEnd={(v) => {
            onSeek(v)
            seeking.current = false
            setSeekValue(null)
            setProgress((p) => ({ ...p, position: v }))
          }}
          valuePosition="none"
          leftIcon={null}
          rightIcon={null}
          thickness={5}
          activeThickness={9}
          maxStretch={30}
          trackColor="rgb(255 255 255 / 0.16)"
          rangeColor="rgb(255 255 255 / 0.9)"
          style={{ width: '100%' }}
          ariaLabel="Posição da música"
        />
        <span className="music-card__time">−{clock(duration - position)}</span>
      </div>

      <div className="music-card__foot">
        <div className="music-card__volume">
          <ElasticSlider
            value={muted ? 0 : Math.round(volume * 100)}
            startingValue={0}
            maxValue={100}
            onChange={(v) => onVolume(v / 100)}
            valuePosition="none"
            leftIcon={muted || volume === 0 ? <MutedIcon size={16} /> : <VolumeLowIcon size={16} />}
            rightIcon={<VolumeIcon size={16} />}
            thickness={5}
            activeThickness={9}
            maxStretch={30}
            wheel
            trackColor="rgb(255 255 255 / 0.16)"
            rangeColor="rgb(255 255 255 / 0.9)"
            iconColor="rgb(255 255 255 / 0.58)"
            style={{ width: '100%' }}
            ariaLabel="Volume"
          />
        </div>
        <button
          type="button"
          className={`music-card__list-toggle ${listOpen ? 'is-active' : ''}`}
          onClick={() => setListOpen((v) => !v)}
          aria-expanded={listOpen}
          aria-label={listOpen ? 'Fechar lista de músicas' : 'Abrir lista de músicas'}
          title="Playlist"
        >
          <PlaylistIcon size={16} />
          <span>{tracks.length}</span>
        </button>
        <a
          href={APPLE_MUSIC_PLAYLIST_URL}
          target="_blank"
          rel="noreferrer"
          aria-label="Ouvir a playlist no Apple Music"
          title="Ouvir no Apple Music"
        >
          ↗
        </a>
      </div>

      <div className="music-card__list-wrap" aria-hidden={!listOpen}>
        <ul className="music-card__list" ref={listRef}>
          {tracks.map((t, i) => (
            <li key={t.previewUrl}>
              <button
                type="button"
                className={`music-card__track ${i === index ? 'is-current' : ''}`}
                onClick={() => onSelect(i)}
                tabIndex={listOpen ? 0 : -1}
              >
                {t.artworkUrl100 ? (
                  <img src={t.artworkUrl100} alt="" width={34} height={34} />
                ) : (
                  <span />
                )}
                <span className="music-card__track-meta">
                  <span>{t.trackName}</span>
                  <span>{t.artistName}</span>
                </span>
                {i === index && isPlaying && (
                  <span className="music-card__eq" aria-label="tocando">
                    <i />
                    <i />
                    <i />
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
