import { useEffect, useRef, useState } from 'react'
import DriftWall from '../DriftWall/DriftWall'
import { PHOTOS } from '../../config/photos'
import './Intro.css'

type Props = {
  /** Chamado quando a foto deve começar a aparecer. */
  onOpen: () => void
}

const OPEN_MS = 2400
/** Quando a foto começa a surgir por baixo do muro (quase junto com o toque). */
const REVEAL_AT = 150

/** As fotos do site, em tamanho pequeno, para o muro da abertura. */
const WALL_ITEMS = PHOTOS.map((photo) => ({
  image: photo.src.replace('/photos/', '/photos/wall/'),
  title: photo.caption,
}))

/** Tamanho dos quadros conforme a tela (celular, tablet, computador). */
const wallSize = () => {
  const w = window.innerWidth
  if (w < 640) return { columns: 5, tileWidth: 96, tileHeight: 128, gap: 10 }
  if (w < 1100) return { columns: 6, tileWidth: 140, tileHeight: 186, gap: 14 }
  return { columns: 8, tileWidth: 170, tileHeight: 226, gap: 18 }
}

/**
 * Tela de abertura: um muro inclinado com as fotos do site subindo e descendo
 * em colunas (Drift Wall, do React Bits), que segue o mouse e levanta a foto
 * sob o cursor. No toque o muro avança, se desfoca e some, e a foto aparece
 * por trás. O toque também libera o som no iPhone.
 */
export function Intro({ onOpen }: Props) {
  const [opening, setOpening] = useState(false)
  const [gone, setGone] = useState(false)
  const opened = useRef(false)
  const [size, setSize] = useState(wallSize)
  useEffect(() => {
    const onResize = () => setSize(wallSize())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const open = () => {
    if (opened.current) return
    opened.current = true
    setOpening(true)
    window.setTimeout(onOpen, REVEAL_AT)
    window.setTimeout(() => setGone(true), OPEN_MS)
  }

  // Qualquer tecla também abre.
  const openRef = useRef(open)
  useEffect(() => {
    openRef.current = open
  })
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      event.preventDefault()
      openRef.current()
    }
    window.addEventListener('keydown', onKey, { once: true })
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (gone) return null

  return (
    <button
      type="button"
      className={`intro ${opening ? 'is-opening' : ''}`}
      onClick={open}
      aria-label="Abrir o site"
    >
      <span className="intro__wall" aria-hidden>
        <DriftWall
          items={WALL_ITEMS}
          {...size}
          radius={12}
          tilt={18}
          turn={-16}
          perspective={1100}
          depth={140}
          speed={34}
          variance={0.45}
          parallax={0.7}
          lift={70}
          fade={0.45}
          dim={0.85}
          overlayColor="#0c0d0b"
        />
      </span>

      <span className="intro__words" aria-hidden>
        <span className="intro__title">photos</span>
        <span className="intro__hint">toque para entrar</span>
      </span>
    </button>
  )
}
