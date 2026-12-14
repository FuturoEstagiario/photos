import { useState } from 'react'
import './MusicPlayer.css'

const PLAYLIST_EMBED_URL =
  'https://embed.music.apple.com/br/playlist/pl.u-yZyVEjLCdAZ1ode?l=en-GB'

type Props = {
  /** Música de fundo está desligada? */
  soundMuted: boolean
  onToggleSound: () => void
  /** Avisa quando o painel da playlist abre/fecha (para abaixar a música de fundo). */
  onOpenChange?: (open: boolean) => void
}

export function MusicPlayer({ soundMuted, onToggleSound, onOpenChange }: Props) {
  const [open, setOpen] = useState(false)

  const toggle = () => {
    const next = !open
    setOpen(next)
    onOpenChange?.(next)
  }

  return (
    <div className={`music-player ${open ? 'is-open' : ''}`}>
      {/* O iframe fica sempre montado: esconder com CSS em vez de desmontar
          faz a música continuar tocando quando o painel fecha. */}
      <div className="music-player__panel" aria-hidden={!open}>
        <iframe
          title="Playlist no Apple Music"
          src={PLAYLIST_EMBED_URL}
          height={450}
          allow="autoplay *; encrypted-media *; fullscreen *; clipboard-write"
          sandbox="allow-forms allow-popups allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation-by-user-activation"
          loading="lazy"
        />
      </div>

      <div className="music-player__buttons">
        <button
          type="button"
          className="music-player__button music-player__button--small"
          onClick={onToggleSound}
          aria-pressed={soundMuted}
          aria-label={soundMuted ? 'Ligar música de fundo' : 'Desligar música de fundo'}
        >
          {soundMuted ? '🔇' : '🔊'}
        </button>

        <button
          type="button"
          className="music-player__button"
          onClick={toggle}
          aria-expanded={open}
          aria-label={open ? 'Fechar playlist' : 'Abrir playlist'}
        >
          {open ? '✕' : '🎧'}
        </button>
      </div>
    </div>
  )
}
