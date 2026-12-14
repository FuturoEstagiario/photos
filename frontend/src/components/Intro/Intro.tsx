import { useEffect, useRef, useState } from 'react'
import LiquidEther from '../LiquidEther/LiquidEther'
import './Intro.css'

type Props = {
  /** Chamado quando a foto deve começar a aparecer. */
  onOpen: () => void
}

const OPEN_MS = 2400
/** Quando a foto começa a surgir por baixo do fluido (quase junto com o toque). */
const REVEAL_AT = 150

/**
 * Tela de abertura: um fluido de luz (Liquid Ether, do React Bits) que se mexe
 * sozinho e segue o dedo/mouse. No toque o fluido respinga, se dissolve e a
 * foto aparece por trás. O toque também libera o som no iPhone.
 */
export function Intro({ onOpen }: Props) {
  const [opening, setOpening] = useState(false)
  const [gone, setGone] = useState(false)
  const opened = useRef(false)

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
      <span className="intro__fluid" aria-hidden>
        <LiquidEther
          // Cores tiradas das fotos: musgo das árvores, pedra/verde-acinzentado,
          // azul do céu de fim de tarde e a luz clara do céu.
          colors={['#2f4420', '#5f6f52', '#6c80a0', '#cfd8e0']}
          mouseForce={20}
          cursorSize={100}
          resolution={0.5}
          autoDemo
          autoSpeed={0.5}
          autoIntensity={2.2}
          clickBurst
          backgroundColor="#0c0d0b"
        />
      </span>

      <span className="intro__words" aria-hidden>
        <span className="intro__title">photos</span>
        <span className="intro__hint">toque para entrar</span>
      </span>
    </button>
  )
}
