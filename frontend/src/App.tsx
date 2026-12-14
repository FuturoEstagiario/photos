import { MusicPlayer } from './components/MusicPlayer/MusicPlayer'
import { useAmbientAudio } from './hooks/useAmbientAudio'
import './App.css'

function App() {
  const ambient = useAmbientAudio({ src: '/audio/ambient.m4a', fadeSeconds: 4 })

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
            <p>Curitiba por outros ângulos.</p>
          </div>
        </section>

        <section className="intro">
          <p>Mais fotos em breve.</p>
        </section>
      </main>

      <MusicPlayer
        soundMuted={ambient.muted}
        onToggleSound={() => ambient.setMuted(!ambient.muted)}
        onOpenChange={ambient.setDucked}
      />
    </>
  )
}

export default App
