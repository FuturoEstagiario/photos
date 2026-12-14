import { useRef, useState, type MouseEvent } from 'react'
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
}

type Heart = { id: number; x: number; y: number }

const DOUBLE_TAP_MS = 400
const DOUBLE_TAP_DISTANCE = 40

export function PhotoHero({ id, src, alt, width, height, title, caption }: Props) {
  const lastTap = useRef<{ time: number; x: number; y: number } | null>(null)
  const [hearts, setHearts] = useState<Heart[]>([])
  const { liked, like, toggle } = useLike(id)

  // Usa o evento de clique (cada toque no celular gera um): é o mais confiável
  // no iPhone. Dois cliques próximos, em menos de 400 ms, contam como toque duplo.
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
          <div className="hero__frame" onClick={onTap}>
            <img
              className="hero__photo"
              src={src}
              alt={alt}
              width={width}
              height={height}
              draggable={false}
            />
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
