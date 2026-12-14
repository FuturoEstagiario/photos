import { useEffect, useRef, useState, type CSSProperties } from 'react'
import './Intro.css'

type Props = {
  /** Chamado no toque: o diafragma começa a abrir e o site faz a entrada. */
  onOpen: () => void
}

const OPEN_MS = 1500

// Seis lâminas, uma a cada 60°, como no diafragma de uma lente.
const BLADES = [0, 60, 120, 180, 240, 300]

/**
 * Tela de abertura: a tela inteira é o diafragma fechado de uma câmera, com um
 * furinho de luz no centro. No toque, as lâminas giram e abrem, e a foto aparece
 * pelo buraco. O primeiro toque também libera o som no iPhone.
 */
export function Intro({ onOpen }: Props) {
  const [opening, setOpening] = useState(false)
  const [gone, setGone] = useState(false)
  const opened = useRef(false)

  const open = () => {
    if (opened.current) return
    opened.current = true
    setOpening(true)
    onOpen()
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
      <svg
        className="intro__shutter"
        viewBox="0 0 100 100"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden
      >
        <defs>
          {/* Lâmina: mais clara perto da borda que fecha, escura para fora. */}
          <linearGradient id="blade" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#26262b" />
            <stop offset="0.08" stopColor="#151518" />
            <stop offset="1" stopColor="#0a0a0c" />
          </linearGradient>
          <radialGradient id="light">
            <stop offset="0" stopColor="#fff3dc" stopOpacity="0.85" />
            <stop offset="0.4" stopColor="#ffd9a0" stopOpacity="0.25" />
            <stop offset="1" stopColor="#ffd9a0" stopOpacity="0" />
          </radialGradient>
        </defs>
        {/* Luz atrás do diafragma, vazando pelo furinho do centro. */}
        <circle className="intro__light" cx="50" cy="50" r="14" fill="url(#light)" />
        <g className="intro__spin">
          {BLADES.map((angle) => (
            <g
              key={angle}
              className="intro__blade"
              style={{ '--a': `${angle}deg` } as CSSProperties}
            >
              {/* Meio-plano cuja borda passa perto do centro, levemente inclinada. */}
              <g transform="rotate(18 50 50)">
                <rect x="-150" y="-250" width="400" height="300" fill="url(#blade)" />
                <line x1="-150" y1="50" x2="250" y2="50" className="intro__edge" />
              </g>
            </g>
          ))}
        </g>
      </svg>
      <span className="intro__hint">toque para abrir</span>
    </button>
  )
}
