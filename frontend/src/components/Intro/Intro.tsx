import { useEffect, useRef, useState } from 'react'
import './Intro.css'

type Props = {
  /** Chamado no toque: a cidade "desperta" e o site faz a entrada. */
  onOpen: () => void
}

const OPEN_MS = 3200

/**
 * Tela de abertura — "a cidade sonha de olhos abertos".
 * A tela é um olho fechado: duas pálpebras negras e uma linha de luz no meio.
 * No toque o olho entreabre, pisca, como quem acorda, e então se abre de vez;
 * a foto aparece do outro lado, ainda sem cor, e a cor vai "sangrando" para ela.
 * O toque também libera o som no iPhone.
 */
export function Intro({ onOpen }: Props) {
  const [opening, setOpening] = useState(false)
  const [gone, setGone] = useState(false)
  const opened = useRef(false)

  const open = () => {
    if (opened.current) return
    opened.current = true
    setOpening(true)
    // A foto começa a aparecer quando o olho já está se abrindo de vez (depois
    // da piscada). O som não depende disso: o próprio toque já o libera.
    window.setTimeout(onOpen, 700)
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
      <span className="intro__lid intro__lid--top" aria-hidden />
      <span className="intro__lid intro__lid--bottom" aria-hidden />
      <span className="intro__horizon" aria-hidden />

      <span className="intro__words" aria-hidden>
        <em className="intro__phrase">a cidade sonha de olhos abertos</em>
        <span className="intro__hint">toque para despertar</span>
      </span>

      <span className="intro__grain" aria-hidden />
    </button>
  )
}
