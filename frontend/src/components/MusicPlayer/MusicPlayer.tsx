import { useState } from 'react'
import type { Track } from '../../services/itunes'
import { APPLE_MUSIC_PLAYLIST_URL } from '../../config/playlist'
import { CloseIcon, MutedIcon, NextIcon, PlaylistIcon, VolumeIcon } from '../Icons/Icons'
import './MusicPlayer.css'

type Props = {
  tracks: Track[]
  /** Faixa atual */
  index: number | null
  playing: boolean
  muted: boolean
  onToggleMute: () => void
  onSelect: (index: number) => void
  onNext: () => void
}

export function MusicPlayer({
  tracks,
  index,
  playing,
  muted,
  onToggleMute,
  onSelect,
  onNext,
}: Props) {
  const [open, setOpen] = useState(false)

  return (
    <div className={`music-player ${open ? 'is-open' : ''}`}>
      <div className="music-player__panel" aria-hidden={!open}>
        <ul className="music-player__list">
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
                    <img src={track.artworkUrl100} alt="" width={44} height={44} />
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
        <button
          type="button"
          className="music-player__button"
          onClick={onNext}
          aria-label="Próxima música"
          title="Próxima"
        >
          <NextIcon />
        </button>
        <button
          type="button"
          className="music-player__button"
          onClick={onToggleMute}
          aria-pressed={muted}
          aria-label={muted ? 'Ligar música' : 'Desligar música'}
          title={muted ? 'Ligar som' : 'Desligar som'}
        >
          {muted ? <MutedIcon /> : <VolumeIcon />}
        </button>
        <span className="music-player__divider" aria-hidden />
        <button
          type="button"
          className={`music-player__button ${open ? 'is-active' : ''}`}
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-label={open ? 'Fechar lista de músicas' : 'Abrir lista de músicas'}
          title="Músicas"
        >
          {open ? <CloseIcon /> : <PlaylistIcon />}
        </button>
      </div>
    </div>
  )
}
