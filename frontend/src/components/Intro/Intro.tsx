import { useEffect, useRef, useState, type CSSProperties } from 'react'
import './Intro.css'

type Props = {
  /** Chamado no toque: a íris começa a abrir e o site faz a entrada. */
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

const OPEN_MS = 1500

// Raios de luz que saem do centro no disparo (12, entre as lâminas e sobre elas).
const RAYS = Array.from({ length: 12 }, (_, i) => i * 30 + 15)

/**
 * Tela de abertura: o ícone de íris no centro e um "toque para abrir". O primeiro
 * toque é também o que libera o som no iPhone; a íris gira e abre "atravessando"
 * a câmera, e por trás dela a foto entra com o degradê.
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

  // Enter, espaço ou qualquer tecla também abrem.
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
      {/* Luzes do disparo: brilho atrás da íris, clarão, onda e raios. */}
      <span className="intro__halo" aria-hidden />
      <span className="intro__flash" aria-hidden />
      <span className="intro__wave" aria-hidden />
      <span className="intro__wave intro__wave--late" aria-hidden />
      {RAYS.map((angle, i) => (
        <span
          key={angle}
          className="intro__ray"
          style={{ '--a': `${angle}deg`, '--d': `${(i % 3) * 40}ms` } as CSSProperties}
          aria-hidden
        />
      ))}
      <svg className="intro__iris" viewBox="0 0 64 64" aria-hidden>
        <circle className="intro__ring" cx="32" cy="32" r="19" />
        <g className="intro__blades">
          {BLADES.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
      </svg>
      <span className="intro__hint">toque para abrir</span>
    </button>
  )
}
