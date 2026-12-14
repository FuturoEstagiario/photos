import { useEffect, useState } from 'react'
import { MusicPlayer } from './components/MusicPlayer/MusicPlayer'
import { useAmbientAudio } from './hooks/useAmbientAudio'
import { findTrack, type Track } from './services/itunes'
import './App.css'

// Primeira música da playlist; toca a prévia de 30s em loop.
const BACKGROUND_TRACK = 'Matuê Crack com Mussilon'
// Usada se a busca na iTunes API falhar.
const FALLBACK_AUDIO = '/audio/ambient.m4a'

function App() {
  const [track, setTrack] = useState<Track | null>(null)
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    findTrack(BACKGROUND_TRACK)
      .then((found) => {
        setTrack(found)
        setSrc(found?.previewUrl ?? FALLBACK_AUDIO)
      })
      .catch(() => setSrc(FALLBACK_AUDIO))
  }, [])

  const ambient = useAmbientAudio({ src, fadeSeconds: 4 })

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

      {track && ambient.playing && (
        <a className="now-playing" href={track.trackViewUrl} target="_blank" rel="noreferrer">
          ♪ {track.trackName} · {track.artistName}
          <span className="now-playing__hint">ouvir no Apple Music</span>
        </a>
      )}

      {new URLSearchParams(location.search).has('debug') && (
        <pre className="debug">{ambient.debug || 'aguardando toque'}</pre>
      )}

      <MusicPlayer
        soundMuted={ambient.muted}
        onToggleSound={() => ambient.setMuted(!ambient.muted)}
        // Abrir a playlist desliga a música de fundo, para não tocarem duas
        // músicas juntas (o site não consegue saber o que toca dentro do player
        // da Apple). Para voltar, é só tocar em 🔇.
        onOpenChange={(open) => open && ambient.setMuted(true)}
      />
    </>
  )
}

export default App
