import { MusicPlayer } from './components/MusicPlayer/MusicPlayer'
import { useAmbientAudio } from './hooks/useAmbientAudio'
import './App.css'

function App() {
  const ambient = useAmbientAudio({ src: '/audio/ambient.m4a', fadeSeconds: 4 })

  return (
    <>
      <main className="page">
        <h1>photos</h1>
        <p>Curitiba por outros ângulos. Em breve.</p>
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
