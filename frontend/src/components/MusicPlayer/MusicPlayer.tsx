import { useState } from 'react'
import './MusicPlayer.css'

const PLAYLIST_EMBED_URL =
  'https://embed.music.apple.com/br/playlist/pl.u-yZyVEjLCdAZ1ode?l=en-GB'

export function MusicPlayer() {
  const [open, setOpen] = useState(false)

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

      <button
        type="button"
        className="music-player__toggle"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={open ? 'Fechar playlist' : 'Abrir playlist'}
      >
        {open ? '✕' : '🎧'}
      </button>
    </div>
  )
}
