import { useState } from 'react'
import type { Track } from '../../services/itunes'
import { APPLE_MUSIC_EMBED_URL, APPLE_MUSIC_PLAYLIST_URL } from '../../config/playlist'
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
  /** A pessoa abriu a aba do Apple Music (o site desliga as prévias). */
  onOpenApple: () => void
}

type Tab = 'previews' | 'apple'

export function MusicPlayer({
  tracks,
  index,
  playing,
  muted,
  onToggleMute,
  onSelect,
  onNext,
  onOpenApple,
}: Props) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<Tab>('previews')
  // O player da Apple só é carregado na primeira vez que a aba abre, e depois
  // fica montado (escondido) para a música dele não parar ao trocar de aba.
  const [appleLoaded, setAppleLoaded] = useState(false)

  // O site não consegue pausar o player da Apple, mas tirar ele da página faz a
  // música dele parar na hora. Fazemos isso sempre que as prévias voltam a tocar,
  // para nunca tocarem duas músicas juntas.
  const stopApple = () => {
    setAppleLoaded(false)
    setTab('previews')
  }

  const select = (i: number) => {
    stopApple()
    onSelect(i)
  }

  const next = () => {
    stopApple()
    onNext()
  }

  const toggleMute = () => {
    if (muted) stopApple() // vai voltar a tocar as prévias
    onToggleMute()
  }

  const openTab = (tabToOpen: Tab) => {
    setTab(tabToOpen)
    if (tabToOpen === 'apple') {
      setAppleLoaded(true)
      onOpenApple()
    }
  }

  return (
    <div className={`music-player ${open ? 'is-open' : ''}`}>
      <div className="music-player__panel" aria-hidden={!open}>
        <div className="music-player__tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'previews'}
            onClick={() => openTab('previews')}
          >
            Prévias
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'apple'}
            onClick={() => openTab('apple')}
          >
            Apple Music
          </button>
        </div>

        {appleLoaded && (
          <div className="music-player__apple-embed" hidden={tab !== 'apple'}>
            <iframe
              title="Playlist no Apple Music"
              src={APPLE_MUSIC_EMBED_URL}
              height={450}
              allow="autoplay *; encrypted-media *; fullscreen *; clipboard-write"
              sandbox="allow-forms allow-popups allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation-by-user-activation"
            />
            <p className="music-player__note">
              Aqui toca a música completa se você tiver Apple Music. As prévias do site ficam
              desligadas enquanto isso.
            </p>
          </div>
        )}

        <div hidden={tab !== 'previews'}>
          <ul className="music-player__list">
            {tracks.map((track, i) => {
              const current = i === index
              return (
                <li key={track.previewUrl}>
                  <button
                    type="button"
                    className={`music-player__track ${current ? 'is-current' : ''}`}
                    onClick={() => select(i)}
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
      </div>

      <div className="music-player__buttons">
        <button
          type="button"
          className="music-player__button music-player__button--small"
          onClick={next}
          aria-label="Próxima música"
        >
          ⏭
        </button>
        <button
          type="button"
          className="music-player__button music-player__button--small"
          onClick={toggleMute}
          aria-pressed={muted}
          aria-label={muted ? 'Ligar música' : 'Desligar música'}
        >
          {muted ? '🔇' : '🔊'}
        </button>
        <button
          type="button"
          className="music-player__button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-label={open ? 'Fechar lista de músicas' : 'Abrir lista de músicas'}
        >
          {open ? '✕' : '🎧'}
        </button>
      </div>
    </div>
  )
}
