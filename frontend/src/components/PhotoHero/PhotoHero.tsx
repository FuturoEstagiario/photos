import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { useLike } from '../../hooks/useLike'
import './PhotoHero.css'

type Props = {
  id: string
  src: string
  alt: string
  width: number
  height: number
  title: string
  /** Intensidade dos graves da música agora (0 a 1). */
  getBassLevel: () => number
}

type Heart = { id: number; x: number; y: number }

const DOUBLE_TAP_MS = 300
const DOUBLE_TAP_DISTANCE = 40

export function PhotoHero({ id, src, alt, width, height, title, getBassLevel }: Props) {
  const photoRef = useRef<HTMLImageElement>(null)
  const impulse = useRef(0) // "empurrão" extra quando a pessoa toca
  const lastTap = useRef<{ time: number; x: number; y: number } | null>(null)
  const [hearts, setHearts] = useState<Heart[]>([])
  const { liked, like, toggle } = useLike(id)

  // A foto "respira" com a música: cresce um pouco com os graves e dá um pulso
  // mais forte nas batidas (quando o grave sobe acima da média recente).
  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduceMotion) return
    let frame = 0
    let average = 0
    let pulse = 0
    const loop = () => {
      const level = getBassLevel()
      average += (level - average) * 0.05
      const beat = Math.max(0, level - average * 1.1)
      // Sobe rápido na batida e desce devagar.
      pulse = Math.max(pulse * 0.9, beat * 2.2)
      impulse.current *= 0.9
      const scale = 1 + level * 0.025 + pulse * 0.05 + impulse.current
      const brightness = 1 + pulse * 0.12
      const photo = photoRef.current
      if (photo) {
        photo.style.transform = `scale(${scale.toFixed(4)})`
        photo.style.filter = `brightness(${brightness.toFixed(3)})`
      }
      frame = window.requestAnimationFrame(loop)
    }
    frame = window.requestAnimationFrame(loop)
    return () => window.cancelAnimationFrame(frame)
  }, [getBassLevel])

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    impulse.current = 0.03

    const previous = lastTap.current
    const isDoubleTap =
      previous &&
      event.timeStamp - previous.time < DOUBLE_TAP_MS &&
      Math.hypot(x - previous.x, y - previous.y) < DOUBLE_TAP_DISTANCE

    if (isDoubleTap) {
      // Igual ao Instagram: dois toques só curtem, nunca descurtem.
      like()
      const heart = { id: event.timeStamp, x, y }
      setHearts((list) => [...list, heart])
      window.setTimeout(() => setHearts((list) => list.filter((h) => h.id !== heart.id)), 900)
      lastTap.current = null
    } else {
      lastTap.current = { time: event.timeStamp, x, y }
    }
  }

  return (
    <section className="hero" onPointerUp={onPointerUp}>
      <img
        ref={photoRef}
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

      <div className="hero__text">
        <h1>{title}</h1>
        <button
          type="button"
          className={`hero__like ${liked ? 'is-liked' : ''}`}
          onPointerUp={(event) => event.stopPropagation()}
          onClick={toggle}
          aria-pressed={liked}
          aria-label={liked ? 'Descurtir foto' : 'Curtir foto'}
        >
          {liked ? '♥' : '♡'}
        </button>
      </div>
    </section>
  )
}
