import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { useLike } from '../../hooks/useLike'
import './PhotoHero.css'

type Props = {
  id: string
  src: string
  alt: string
  width: number
  height: number
  title: string
  caption: string
  /** Intensidade dos graves da música agora (0 a 1). */
  getBassLevel: () => number
}

type Heart = { id: number; x: number; y: number }

const DOUBLE_TAP_MS = 400
const DOUBLE_TAP_DISTANCE = 40

/** Cor média da foto, para a luz da moldura combinar com ela. */
function averageColor(img: HTMLImageElement) {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 8
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0, 8, 8)
    const data = ctx.getImageData(0, 0, 8, 8).data
    let r = 0
    let g = 0
    let b = 0
    for (let i = 0; i < data.length; i += 4) {
      r += data[i]
      g += data[i + 1]
      b += data[i + 2]
    }
    const n = data.length / 4
    // Clareia a cor para a luz não ficar escura.
    const lift = (c: number) => Math.round(c / n + (255 - c / n) * 0.45)
    return `${lift(r)} ${lift(g)} ${lift(b)}`
  } catch {
    return '255 255 255'
  }
}

export function PhotoHero({ id, src, alt, width, height, title, caption, getBassLevel }: Props) {
  const frameRef = useRef<HTMLDivElement>(null)
  const lastTap = useRef<{ time: number; x: number; y: number } | null>(null)
  const [hearts, setHearts] = useState<Heart[]>([])
  const { liked, like, toggle } = useLike(id)

  // Usa o evento de clique (cada toque no celular gera um): é o mais confiável
  // no iPhone. Dois cliques próximos, em menos de 400 ms, contam como toque duplo.
  // Luz na moldura no ritmo da música: acende de leve a cada batida (quando o
  // grave sobe acima da média recente) e apaga devagar.
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let frame = 0
    let average = 0
    let glow = 0
    const loop = () => {
      const level = getBassLevel()
      average += (level - average) * 0.04
      const beat = Math.max(0, level - average * 1.08)
      glow = Math.max(glow * 0.92, Math.min(1, beat * 4.5))
      frameRef.current?.style.setProperty('--glow', glow.toFixed(3))
      frame = window.requestAnimationFrame(loop)
    }
    frame = window.requestAnimationFrame(loop)
    return () => window.cancelAnimationFrame(frame)
  }, [getBassLevel])

  const onTap = (event: MouseEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    const now = performance.now()

    const previous = lastTap.current
    const isDoubleTap =
      previous &&
      now - previous.time < DOUBLE_TAP_MS &&
      Math.hypot(x - previous.x, y - previous.y) < DOUBLE_TAP_DISTANCE

    if (isDoubleTap) {
      // Igual ao Instagram: dois toques só curtem, nunca descurtem.
      like()
      const heart = { id: now, x, y }
      setHearts((list) => [...list, heart])
      window.setTimeout(() => setHearts((list) => list.filter((h) => h.id !== heart.id)), 900)
      lastTap.current = null
    } else {
      lastTap.current = { time: now, x, y }
    }
  }

  return (
    <section className="hero">
      {/* Fundo: a própria foto, desfocada e escurecida, para a moldura combinar com ela. */}
      <div className="hero__backdrop" style={{ backgroundImage: `url(${src})` }} aria-hidden />

      <header className="hero__header">
        <h1>{title}</h1>
      </header>

      <figure className="hero__figure">
        <div className="hero__card">
          <div ref={frameRef} className="hero__frame" onClick={onTap}>
            <img
              onLoad={(event) =>
                frameRef.current?.style.setProperty(
                  '--glow-color',
                  averageColor(event.currentTarget),
                )
              }
              className="hero__photo"
              src={src}
              alt={alt}
              width={width}
              height={height}
              draggable={false}
            />
            <span className="hero__glow" aria-hidden />
            {hearts.map((heart) => (
              <span
                key={heart.id}
                className="hero__heart"
                style={{ left: heart.x, top: heart.y }}
                aria-hidden
              >
                ♥
              </span>
            ))}
          </div>

          <figcaption className="hero__caption">
            <span>{caption}</span>
            <button
              type="button"
              className={`hero__like ${liked ? 'is-liked' : ''}`}
              onClick={toggle}
              aria-pressed={liked}
              aria-label={liked ? 'Descurtir foto' : 'Curtir foto'}
            >
              {liked ? '♥' : '♡'}
            </button>
          </figcaption>
        </div>
      </figure>
    </section>
  )
}
