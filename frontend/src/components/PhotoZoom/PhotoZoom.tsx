import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { CloseIcon } from '../Icons/Icons'
import './PhotoZoom.css'

type Props = {
  src: string
  alt: string
  /** Filtro de cor atual (Portra, P&B…), para a foto ampliada ficar igual. */
  filter: string
  /** Onde a foto está na tela, para a ampliação "sair" dela e voltar para ela. */
  from: DOMRect | null
  onClose: () => void
  /** Troca para a foto anterior/próxima sem sair do zoom. */
  onPrev?: () => void
  onNext?: () => void
  /** Ex.: "06 / 13" */
  counter?: string
}

const MAX = 5 // até 5x

/**
 * Foto em tela cheia com zoom.
 * - Celular: pinça com dois dedos para aproximar, arraste para mover, toque
 *   duplo para aproximar/voltar; arrastar para baixo (sem zoom) fecha.
 * - Computador: rodinha do mouse aproxima no ponto do cursor, arraste move,
 *   clique duplo aproxima/volta; Esc fecha.
 */
export function PhotoZoom({ src, alt, filter, from, onClose, onPrev, onNext, counter }: Props) {
  const imgRef = useRef<HTMLImageElement>(null)
  const view = useRef({ scale: 1, x: 0, y: 0 })
  const [closing, setClosing] = useState(false)
  const [ui, setUi] = useState({ scale: 1 })
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{
    scale: number
    x: number
    y: number
    dist: number
    cx: number
    cy: number
    startY: number
    moved: boolean
  } | null>(null)
  const lastTap = useRef(0)

  const apply = (animate = false) => {
    const img = imgRef.current
    if (!img) return
    const v = view.current
    img.style.transition = animate ? 'transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1)' : 'none'
    img.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.scale})`
    setUi({ scale: v.scale })
  }

  /** Não deixa a foto sair da tela quando ampliada. */
  const clamp = () => {
    const img = imgRef.current
    if (!img) return
    const v = view.current
    v.scale = Math.min(MAX, Math.max(1, v.scale))
    const w = img.offsetWidth * v.scale
    const h = img.offsetHeight * v.scale
    const maxX = Math.max(0, (w - window.innerWidth) / 2)
    const maxY = Math.max(0, (h - window.innerHeight) / 2)
    v.x = Math.min(maxX, Math.max(-maxX, v.x))
    v.y = Math.min(maxY, Math.max(-maxY, v.y))
    if (v.scale === 1) {
      v.x = 0
      v.y = 0
    }
  }

  /** Amplia mantendo o ponto (px, py) da tela parado embaixo do dedo/cursor. */
  const zoomAt = (scale: number, px: number, py: number) => {
    const v = view.current
    const next = Math.min(MAX, Math.max(1, scale))
    const cx = px - window.innerWidth / 2
    const cy = py - window.innerHeight / 2
    v.x = cx - ((cx - v.x) * next) / v.scale
    v.y = cy - ((cy - v.y) * next) / v.scale
    v.scale = next
  }

  // Trocou de foto (setas): volta ao tamanho normal, centralizada.
  const firstSrc = useRef(src)
  const [swapped, setSwapped] = useState(false)
  useEffect(() => {
    if (src === firstSrc.current) return
    firstSrc.current = src
    setSwapped(true)
    view.current = { scale: 1, x: 0, y: 0 }
    apply()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src])

  const close = () => {
    if (closing) return
    view.current = { scale: 1, x: 0, y: 0 }
    apply(true)
    setClosing(true)
    window.setTimeout(onClose, 320)
  }
  const closeRef = useRef(close)
  useEffect(() => {
    closeRef.current = close
  })

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const onWheel = (event: ReactWheelEvent) => {
    const factor = Math.exp(-event.deltaY * 0.0022)
    zoomAt(view.current.scale * factor, event.clientX, event.clientY)
    clamp()
    apply()
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const pts = [...pointers.current.values()]
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length
    const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length
    const dist = pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0
    gesture.current = { ...view.current, dist, cx, cy, startY: cy, moved: false }
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId) || !gesture.current) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const g = gesture.current
    const pts = [...pointers.current.values()]
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length
    const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length
    if (Math.hypot(cx - g.cx, cy - g.cy) > 4) g.moved = true
    const v = view.current
    if (pts.length > 1 && g.dist) {
      // pinça: a distância entre os dedos define o zoom; o meio deles move
      g.moved = true
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
      v.scale = g.scale
      v.x = g.x
      v.y = g.y
      zoomAt((g.scale * dist) / g.dist, g.cx, g.cy)
      v.x += cx - g.cx
      v.y += cy - g.cy
    } else {
      v.x = g.x + (cx - g.cx)
      v.y = g.y + (cy - g.cy)
    }
    if (v.scale <= 1.001 && pts.length === 1) {
      // sem zoom: só deixa arrastar para baixo (para fechar)
      v.x = 0
      v.y = Math.max(0, cy - g.startY)
      const img = imgRef.current
      if (img) {
        img.style.transition = 'none'
        img.style.transform = `translateY(${v.y}px) scale(${1 - Math.min(0.15, v.y / 2000)})`
        img.parentElement!.style.setProperty('--fade', String(Math.max(0, 1 - v.y / 400)))
      }
      return
    }
    apply()
  }

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId)
    const g = gesture.current
    const v = view.current
    if (pointers.current.size > 0) {
      // ainda tem um dedo na tela: recomeça o gesto a partir dele
      const [p] = [...pointers.current.values()]
      gesture.current = { ...v, dist: 0, cx: p.x, cy: p.y, startY: p.y, moved: true }
      return
    }
    gesture.current = null
    imgRef.current?.parentElement?.style.setProperty('--fade', '1')
    // arrastou para baixo sem zoom: fecha
    if (v.scale <= 1.001 && v.y > 110) {
      close()
      return
    }
    if (!g?.moved) {
      const now = performance.now()
      if (now - lastTap.current < 300) {
        // toque/clique duplo: aproxima 2,5x no ponto ou volta ao normal
        if (v.scale > 1.05) view.current = { scale: 1, x: 0, y: 0 }
        else zoomAt(2.5, event.clientX, event.clientY)
        lastTap.current = 0
      } else {
        lastTap.current = now
      }
    }
    clamp()
    apply(true)
  }

  // Abre "saindo" da foto da página: começa do tamanho e lugar dela.
  const [opened, setOpened] = useState(false)
  useEffect(() => {
    const id = window.requestAnimationFrame(() => setOpened(true))
    return () => window.cancelAnimationFrame(id)
  }, [])

  // Vai direto no <body>, por cima de tudo (inclusive do player de música).
  return createPortal(
    <div
      className={`photo-zoom ${opened && !closing ? 'is-open' : ''}`}
      role="dialog"
      aria-label="Foto ampliada"
      style={
        from
          ? ({
              '--from-x': `${from.left + from.width / 2 - window.innerWidth / 2}px`,
              '--from-y': `${from.top + from.height / 2 - window.innerHeight / 2}px`,
            } as CSSProperties)
          : undefined
      }
    >
      <div
        className="photo-zoom__stage"
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <img
          key={src}
          ref={imgRef}
          className={swapped ? 'is-swapped' : undefined}
          src={src}
          alt={alt}
          style={{ filter }}
          draggable={false}
        />
      </div>
      {onPrev && (
        <button
          type="button"
          className="photo-zoom__nav photo-zoom__nav--prev"
          onClick={onPrev}
          aria-label="Foto anterior"
        >
          <svg viewBox="0 0 40 40" aria-hidden>
            <path d="M23 13 L16 20 L23 27" />
          </svg>
        </button>
      )}
      {onNext && (
        <button
          type="button"
          className="photo-zoom__nav photo-zoom__nav--next"
          onClick={onNext}
          aria-label="Próxima foto"
        >
          <svg viewBox="0 0 40 40" aria-hidden>
            <path d="M17 13 L24 20 L17 27" />
          </svg>
        </button>
      )}
      <div className="photo-zoom__bar">
        {counter && <span>{counter}</span>}
        <span>{Math.round(ui.scale * 100)}%</span>
        <span className="photo-zoom__hint">
          pinça ou rodinha para aproximar · toque duplo · arraste para baixo para sair
        </span>
      </div>
      <button type="button" className="photo-zoom__close" onClick={close} aria-label="Fechar">
        <CloseIcon size={20} />
      </button>
    </div>,
    document.body,
  )
}
