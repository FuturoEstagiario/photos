import { useEffect, useState } from 'react'
import { MusicPlayer } from './components/MusicPlayer/MusicPlayer'
import { PhotoHero } from './components/PhotoHero/PhotoHero'
import { Intro } from './components/Intro/Intro'
import { useBackgroundMusic } from './hooks/useBackgroundMusic'
import { findTracks, type Track } from './services/itunes'
import { APPLE_MUSIC_PLAYLIST_URL, PLAYLIST } from './config/playlist'
import { PHOTOS } from './config/photos'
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
    findTracks(PLAYLIST)
      .then((found) => setTracks(found.length ? found : FALLBACK_TRACKS))
      .catch(() => setTracks(FALLBACK_TRACKS))
  }, [])

  // Volume escolhido no controle (0 a 1), guardado para a próxima visita. O
  // ouvido percebe volume de forma logarítmica, então o controle segue uma curva:
  // no meio dele a música fica num volume confortável de fundo.
  const [volumeLevel, setVolumeLevel] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('photos:volume'))
      return Number.isFinite(saved) && localStorage.getItem('photos:volume') !== null ? saved : 0.6
    } catch {
      return 0.6
    }
  })
  const changeVolume = (value: number) => {
    setVolumeLevel(value)
    try {
      localStorage.setItem('photos:volume', String(value))
    } catch {
      // sem armazenamento (aba anônima etc.): só não lembra na próxima visita
    }
  }
  const music = useBackgroundMusic(tracks, {
    fadeSeconds: 6,
    volume: volumeLevel * volumeLevel * 0.8,
  })

  // Galeria: foto atual, com volta ao início depois da última.
  const [photoIndex, setPhotoIndex] = useState(0)
  // Tela de abertura: o site só faz a entrada depois do primeiro toque.
  const [started, setStarted] = useState(false)

  // Pré-carrega as fotos para a troca ser imediata.
  useEffect(() => {
    PHOTOS.forEach((p) => {
      const img = new Image()
      img.src = p.src
    })
  }, [])

  // Atalhos de teclado: espaço ou M liga/desliga o som, N pula a música.
  // (← e → trocam de foto: ficam com a própria galeria.)
  const { muted, playing, setMuted, next } = music
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      // Espaço num botão focado já aciona o botão; não repete.
      if (event.key === ' ' && (event.target as HTMLElement).closest('button')) return
      if (event.key === ' ' || event.key.toLowerCase() === 'm') {
        event.preventDefault()
        // Primeira tecla da visita: quem começa a música é o próprio toque/tecla.
        if (!playing && !muted) return
        setMuted(!muted)
      }
      if (event.key.toLowerCase() === 'n') next()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [muted, playing, setMuted, next])

  return (
    <>
      <main>
        <PhotoHero
          photos={PHOTOS}
          index={photoIndex}
          onSelect={setPhotoIndex}
          musicOn={music.playing && !music.muted}
          title="photos"
          getMusicPulse={music.getMusicPulse}
          getSpectrum={music.getSpectrum}
          started={started}
        />
      </main>

      <Intro onOpen={() => setStarted(true)} />

      {started && music.current && music.playing && !music.muted && (
        <a
          className="now-playing"
          href={music.current.trackViewUrl}
          target="_blank"
          rel="noreferrer"
        >
          <span className="now-playing__title">
            ♪ {music.current.trackName} · {music.current.artistName}
          </span>
          <span className="now-playing__hint">ouvir no Apple Music</span>
        </a>
      )}

      {started && tracks && (
        <MusicPlayer
          tracks={tracks}
          index={music.index}
          playing={music.playing}
          muted={music.muted}
          onToggleMute={() => music.setMuted(!music.muted)}
          volume={volumeLevel}
          onVolume={(value) => {
            changeVolume(value)
            // mexeu no volume com o som desligado: liga de novo
            if (music.muted && value > 0) music.setMuted(false)
          }}
          onSelect={music.select}
          onNext={music.next}
        />
      )}
    </>
  )
}

export default App
