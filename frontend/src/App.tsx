import { useEffect, useState } from 'react'
import { MusicPlayer } from './components/MusicPlayer/MusicPlayer'
import { useBackgroundMusic } from './hooks/useBackgroundMusic'
import { findTracks, type Track } from './services/itunes'
import { APPLE_MUSIC_PLAYLIST_URL, PLAYLIST_SEARCH_TERMS } from './config/playlist'
import './App.css'

// Usada se a busca na iTunes API falhar.
const FALLBACK_TRACKS: Track[] = [
  {
    trackName: 'Trilha ambiente',
    artistName: 'photos',
    previewUrl: '/audio/ambient.m4a',
    trackViewUrl: APPLE_MUSIC_PLAYLIST_URL,
  },
]

function App() {
  const [tracks, setTracks] = useState<Track[] | null>(null)

  useEffect(() => {
    findTracks(PLAYLIST_SEARCH_TERMS)
      .then((found) => setTracks(found.length ? found : FALLBACK_TRACKS))
      .catch(() => setTracks(FALLBACK_TRACKS))
  }, [])

  const music = useBackgroundMusic(tracks, { fadeSeconds: 4 })
  const showDebug = new URLSearchParams(location.search).has('debug')

  return (
    <>
      <main>
        <section className="hero">
          <img
            className="hero__photo"
            src="/photos/parque.webp"
            alt="Árvores fazendo sombra sobre a grama de uma praça em Curitiba, com prédios ao fundo"
            width={1179}
            height={1562}
          />
          <div className="hero__text">
            <h1>photos</h1>
          </div>
        </section>

        <section className="intro">
          <p>Mais fotos em breve.</p>
        </section>
      </main>

      {music.current && music.playing && !music.muted && (
        <a
          className="now-playing"
          href={music.current.trackViewUrl}
          target="_blank"
          rel="noreferrer"
        >
          ♪ {music.current.trackName} · {music.current.artistName}
          <span className="now-playing__hint">ouvir no Apple Music</span>
        </a>
      )}

      {showDebug && <pre className="debug">{music.debug || 'aguardando toque'}</pre>}

      {tracks && (
        <MusicPlayer
          tracks={tracks}
          index={music.index}
          playing={music.playing}
          muted={music.muted}
          onToggleMute={() => music.setMuted(!music.muted)}
          onSelect={music.select}
          onNext={music.next}
          // O site não consegue controlar o player da Apple; para não tocarem
          // duas músicas juntas, abrir a aba dele desliga as prévias.
          onOpenApple={() => music.setMuted(true)}
        />
      )}
    </>
  )
}

export default App
