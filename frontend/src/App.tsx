import { useEffect, useState } from 'react'
import { MusicPlayer } from './components/MusicPlayer/MusicPlayer'
import { PhotoHero } from './components/PhotoHero/PhotoHero'
import { Intro } from './components/Intro/Intro'
import { MusicCard } from './components/MusicCard/MusicCard'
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

  // Volume do controle (0 a 1). Toda visita começa no meio (50%). O ouvido
  // percebe volume de forma logarítmica, então o controle segue uma curva
  // (volume²): no meio dele a música fica num volume confortável de fundo.
  const [volumeLevel, setVolumeLevel] = useState(0.5)
  const changeVolume = setVolumeLevel
  const music = useBackgroundMusic(tracks, {
    fadeSeconds: 6,
    volume: volumeLevel * volumeLevel,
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

  const onVolume = (value: number) => {
    changeVolume(value)
    // mexeu no volume com o som desligado: liga de novo
    if (music.muted && value > 0) music.setMuted(false)
  }
  const isPlaying = music.playing && !music.muted
  const musicCard = tracks && (
    <MusicCard
      tracks={tracks}
      index={music.index}
      playing={music.playing}
      muted={music.muted}
      volume={volumeLevel}
      onVolume={onVolume}
      onPlayPause={() => music.setMuted(isPlaying)}
      onNext={music.next}
      onPrevious={music.previous}
      onSelect={music.select}
      getProgress={music.getProgress}
      onSeek={music.seek}
    />
  )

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
        // Computador (tela larga): o player completo fica fixo na lateral direita.
        <div className="music-dock">{musicCard}</div>
      )}

      {started && tracks && (
        <MusicPlayer
          panel={musicCard}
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
