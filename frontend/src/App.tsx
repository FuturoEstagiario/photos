import { useEffect, useState } from 'react'
import { MusicPlayer } from './components/MusicPlayer/MusicPlayer'
import { PhotoHero } from './components/PhotoHero/PhotoHero'
import { useBackgroundMusic } from './hooks/useBackgroundMusic'
import { findTracks, type Track } from './services/itunes'
import { APPLE_MUSIC_PLAYLIST_URL, PLAYLIST_SEARCH_TERMS } from './config/playlist'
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
    findTracks(PLAYLIST_SEARCH_TERMS)
      .then((found) => setTracks(found.length ? found : FALLBACK_TRACKS))
      .catch(() => setTracks(FALLBACK_TRACKS))
  }, [])

  const music = useBackgroundMusic(tracks, { fadeSeconds: 6 })

  // Galeria: foto atual, com volta ao início depois da última.
  const [photoIndex, setPhotoIndex] = useState(0)
  const prevPhoto = () => setPhotoIndex((i) => (i - 1 + PHOTOS.length) % PHOTOS.length)
  const nextPhoto = () => setPhotoIndex((i) => (i + 1) % PHOTOS.length)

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
      if (event.key === 'ArrowRight') setPhotoIndex((i) => (i + 1) % PHOTOS.length)
      if (event.key === 'ArrowLeft') setPhotoIndex((i) => (i - 1 + PHOTOS.length) % PHOTOS.length)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [muted, playing, setMuted, next])

  return (
    <>
      <main>
        <PhotoHero
          photo={PHOTOS[photoIndex]}
          index={photoIndex}
          total={PHOTOS.length}
          onPrev={prevPhoto}
          onNext={nextPhoto}
          onSelect={setPhotoIndex}
          thumbs={PHOTOS.map((p) => ({ id: p.id, src: p.thumb, alt: p.alt }))}
          musicOn={music.playing && !music.muted}
          title="photos"
          getMusicPulse={music.getMusicPulse}
          getSpectrum={music.getSpectrum}
        />
      </main>

      {music.current && music.playing && !music.muted && (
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

      {tracks && (
        <MusicPlayer
          tracks={tracks}
          index={music.index}
          playing={music.playing}
          muted={music.muted}
          onToggleMute={() => music.setMuted(!music.muted)}
          onSelect={music.select}
          onNext={music.next}
        />
      )}
    </>
  )
}

export default App
