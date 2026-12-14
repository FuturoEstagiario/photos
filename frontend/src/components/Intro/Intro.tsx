import { useEffect, useRef, useState, type CSSProperties } from 'react'
import './Intro.css'

type Props = {
  /** Chamado no toque: começa a travessia e o site faz a entrada. */
  onOpen: () => void
}

// Lâminas do diafragma (as mesmas do ícone do site), num círculo de raio 19.
const BLADES = [
  'M32 13 L38.93 28',
  'M48.45 22.5 L38.93 36',
  'M48.45 41.5 L32 40',
  'M32 51 L25.07 36',
  'M15.55 41.5 L25.07 28',
  'M15.55 22.5 L32 24',
]

const HINT = 'toque para abrir'
const OPEN_MS = 2600

// Cada letra do convite sai flutuando para um lado, como se perdesse o peso.
const LETTERS = HINT.split('').map((char, i) => {
  const seed = Math.sin(i * 12.9898) * 43758.5453
  const r = seed - Math.floor(seed)
  return {
    char,
    x: (r - 0.5) * 140,
    y: -40 - r * 120,
    rot: (r - 0.5) * 220,
    delay: i * 28,
  }
})

/**
 * Tela de abertura: o ícone de íris e um "toque para abrir". No toque começa uma
 * travessia estranha — a íris se desdobra em cores, as letras flutuam, um túnel
 * hipnótico gira — e a foto chega do outro lado. O toque também libera o som.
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

  const iris = (className: string) => (
    <svg className={`intro__iris ${className}`} viewBox="0 0 64 64" aria-hidden>
      <circle cx="32" cy="32" r="19" />
      <g className="intro__blades">
        {BLADES.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  )

  return (
    <button
      type="button"
      className={`intro ${opening ? 'is-opening' : ''}`}
      onClick={open}
      aria-label="Abrir o site"
    >
      {/* Túnel de anéis e redemoinho de cores: só aparecem na travessia. */}
      <span className="intro__tunnel" aria-hidden />
      <span className="intro__swirl" aria-hidden />

      <span className="intro__mark">
        {/* Duas "sombras" coloridas da íris, que se soltam dela no toque. */}
        {iris('intro__iris--ghost-a')}
        {iris('intro__iris--ghost-b')}
        {iris('intro__iris--main')}
      </span>

      <span className="intro__hint" aria-hidden>
        {LETTERS.map((l, i) => (
          <span
            key={i}
            style={
              {
                '--x': `${l.x}px`,
                '--y': `${l.y}px`,
                '--rot': `${l.rot}deg`,
                '--delay': `${l.delay}ms`,
              } as CSSProperties
            }
          >
            {l.char === ' ' ? ' ' : l.char}
          </span>
        ))}
      </span>
    </button>
  )
}
