import { useEffect, useRef, useState } from 'react'
import { MusicPlayer } from './components/MusicPlayer/MusicPlayer'
import { PhotoHero } from './components/PhotoHero/PhotoHero'
import { Intro } from './components/Intro/Intro'
import { useBackgroundMusic } from './hooks/useBackgroundMusic'
import { findTracks, type Track } from './services/itunes'
import { APPLE_MUSIC_PLAYLIST_URL, PLAYLIST } from './config/playlist'
import { Toaster, showToast } from './components/Toast/Toast'
import { takeApprovedNotices } from './services/suggestionsApi'
import { isTyping } from './utils/typing'
import { useOnline } from './hooks/useOnline'
import { useGallery } from './hooks/useGallery'
import { blurOf } from './config/photos'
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
  const { photos, ready: galleryReady } = useGallery()
  const [photoIndex, setPhotoIndex] = useState(0)
  // Chegaram as fotos enviadas (entram antes das do código): continua na mesma foto.
  const shownPhotos = useRef(photos)
  useEffect(() => {
    const before = shownPhotos.current
    shownPhotos.current = photos
    if (before === photos) return
    setPhotoIndex((i) =>
      Math.max(
        0,
        photos.findIndex((p) => p.id === before[i]?.id),
      ),
    )
  }, [photos])
  // Tela de abertura: o site só faz a entrada depois do primeiro toque.
  const [started, setStarted] = useState(false)
  const online = useOnline(started)

  // Quem sugeriu uma música que o Bruno aprovou recebe o aviso ao entrar.
  useEffect(() => {
    if (!started) return
    const timer = window.setTimeout(() => {
      takeApprovedNotices().then((notices) =>
        notices.forEach((n, i) =>
          window.setTimeout(
            () =>
              showToast(`Música aprovada: ${n.trackName} · ${n.artistName}`, n.artworkUrl, 6000),
            i * 700,
          ),
        ),
      )
    }, 2500)
    return () => window.clearTimeout(timer)
  }, [started])

  // Pré-carrega as fotos para a troca ser imediata — só depois de entrar e
  // uma por vez, quando o navegador está livre (na abertura, travava o mural).
  useEffect(() => {
    if (!started) return
    let cancelled = false
    let i = 0
    // requestIdleCallback não existe no Safari: lá, espera um pouco
    const idle = (fn: () => void) =>
      typeof window.requestIdleCallback === 'function'
        ? window.requestIdleCallback(fn, { timeout: 2000 })
        : setTimeout(fn, 200)
    const nextPhoto = () => {
      if (cancelled || i >= photos.length) return
      const img = new Image()
      const src = photos[i++].src
      img.src = src
      img
        .decode()
        .catch(() => {})
        .finally(() => idle(nextPhoto))
    }
    const start = window.setTimeout(() => idle(nextPhoto), 800)
    return () => {
      cancelled = true
      window.clearTimeout(start)
    }
  }, [started, photos])

  // Atalhos de teclado: espaço ou M liga/desliga o som, N pula a música.
  // (← e → trocam de foto: ficam com a própria galeria.)
  const { muted, playing, setMuted, next } = music
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event)) return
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

  // O carrossel fica escondido atrás da abertura e só monta no toque para
  // entrar: montar antes (junto com o mural, ou depois) congelava o mural, que
  // anda por JavaScript; durante a saída, a animação é do próprio navegador.
  // A primeira foto já fica baixada para aparecer na hora.
  const [entering, setEntering] = useState(false)
  useEffect(() => {
    if (!galleryReady) return
    const first = photos[photoIndex] ?? photos[0]
    for (const src of [first.src, blurOf(first, 'bg'), blurOf(first, 'amb')]) {
      const img = new Image()
      img.src = src
    }
  }, [galleryReady, photos, photoIndex])

  const onVolume = (value: number, resume = true) => {
    changeVolume(value)
    // mexeu no volume com o som desligado: liga de novo (menos durante a
    // prévia de uma sugestão, que só pausou a música de fundo)
    if (resume && music.muted && value > 0) music.setMuted(false)
  }
  return (
    <>
      <main>
        {(entering || started) && (
          <PhotoHero
            photos={photos}
            index={photoIndex}
            onSelect={setPhotoIndex}
            musicOn={music.playing && !music.muted}
            title="photos"
            getMusicPulse={music.getMusicPulse}
            getSpectrum={music.getSpectrum}
            started={started}
            online={online}
          />
        )}
      </main>

      <Intro
        photos={photos}
        ready={galleryReady}
        onEnter={() => setEntering(true)}
        onOpen={() => setStarted(true)}
        onPick={(id) =>
          setPhotoIndex(
            Math.max(
              0,
              photos.findIndex((p) => p.id === id),
            ),
          )
        }
      />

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
          onVolume={onVolume}
          onSelect={music.select}
          onNext={music.next}
          onPrevious={music.previous}
          onPlayPause={() => music.setMuted(music.playing && !music.muted)}
          getProgress={music.getProgress}
          onSeek={music.seek}
        />
      )}

      <Toaster />
    </>
  )
}

export default App
