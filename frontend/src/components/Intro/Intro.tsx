import { useEffect, useRef, useState } from 'react'
import './Intro.css'

type Props = {
  /** Chamado quando a foto deve começar a aparecer (dentro da pupila). */
  onOpen: () => void
}

const OPEN_MS = 3600
/** Quando a foto começa a surgir dentro da pupila. */
const REVEAL_AT = 1050

/**
 * Contorno do olho como recorte: a tela inteira menos uma amêndoa no centro
 * (regra "evenodd": a amêndoa vira um buraco). `w` é a meia-largura e `h` a
 * meia-altura da amêndoa, em px; com h = 0 o olho está fechado.
 */
function eyePath(W: number, H: number, w: number, h: number) {
  const cx = W / 2
  const cy = H / 2
  const r = (n: number) => n.toFixed(1)
  return `path(evenodd, "M0 0 H${r(W)} V${r(H)} H0 Z M${r(cx - w)} ${r(cy)} Q${r(cx)} ${r(cy - h * 2)} ${r(cx + w)} ${r(cy)} Q${r(cx)} ${r(cy + h * 2)} ${r(cx - w)} ${r(cy)} Z")`
}

/**
 * Tela de abertura: um olho fechado — só uma linha de luz no escuro.
 * No toque ele entreabre, pisca, olha (a íris gira de leve) e a pupila dilata
 * até virar a tela inteira; a foto está lá dentro, chegando sem cor e
 * ganhando foco e cor. O toque também libera o som no iPhone.
 */
export function Intro({ onOpen }: Props) {
  const [opening, setOpening] = useState(false)
  const [gone, setGone] = useState(false)
  const opened = useRef(false)
  const lidsRef = useRef<HTMLSpanElement>(null)

  const open = () => {
    if (opened.current) return
    opened.current = true
    setOpening(true)
    window.setTimeout(onOpen, REVEAL_AT)
    window.setTimeout(() => setGone(true), OPEN_MS)

    // Pálpebras: a amêndoa abre, pisca, abre de novo e cresce além da tela.
    const el = lidsRef.current
    if (!el || !('animate' in el)) return
    const W = window.innerWidth
    const H = window.innerHeight
    const eyeW = Math.min(W * 0.42, 260)
    const eyeH = Math.min(H * 0.09, 70)
    const p = (w: number, h: number) => eyePath(W, H, w, h)
    try {
      el.animate(
        [
          { clipPath: p(eyeW * 0.6, 0), offset: 0 },
          { clipPath: p(eyeW, eyeH), offset: 0.16, easing: 'cubic-bezier(.5,0,.5,1)' },
          { clipPath: p(eyeW, 0.5), offset: 0.24, easing: 'cubic-bezier(.4,0,.2,1)' },
          { clipPath: p(eyeW, eyeH * 1.05), offset: 0.33 },
          {
            clipPath: p(eyeW * 1.02, eyeH * 1.08),
            offset: 0.46,
            easing: 'cubic-bezier(.7,0,.2,1)',
          },
          { clipPath: p(W * 1.6, H * 1.4), offset: 1 },
        ],
        { duration: 3300, fill: 'forwards' },
      )
    } catch {
      // Navegador sem animação de recorte: as pálpebras só esmaecem (CSS).
      el.classList.add('is-fallback')
    }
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
      {/* O olho por dentro: íris com fibras e a pupila (um buraco para a foto). */}
      <span className="intro__eye" aria-hidden>
        <span className="intro__iris" />
      </span>
      {/* Pálpebras: a tela toda escura, com a amêndoa recortada. */}
      <span ref={lidsRef} className="intro__lids" aria-hidden />
      <span className="intro__horizon" aria-hidden />
      <span className="intro__hint" aria-hidden>
        toque para despertar
      </span>
      <span className="intro__grain" aria-hidden />
    </button>
  )
}
