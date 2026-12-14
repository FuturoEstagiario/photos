import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { useLike } from '../../hooks/useLike'
import { HeartIcon } from '../Icons/Icons'
import './PhotoHero.css'

type Props = {
  id: string
  src: string
  alt: string
  width: number
  height: number
  title: string
  caption: string
  /** Leitura dos graves da música agora (energia e batida, 0 a 1). */
  getMusicPulse: () => { energy: number; beat: number }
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

export function PhotoHero({ id, src, alt, width, height, title, caption, getMusicPulse }: Props) {
  const frameRef = useRef<HTMLDivElement>(null)
  const lastTap = useRef<{ time: number; x: number; y: number } | null>(null)
  const [hearts, setHearts] = useState<Heart[]>([])
  const { liked, like, toggle } = useLike(id)

  // Luz na moldura, viva e fluida:
  // - A intensidade "respira" com o grave da música (sobe em ~0,15 s e desce em
  //   ~0,9 s), com um leve reforço nas batidas — sem piscar.
  // - O ponto mais claro da borda segue o mouse/dedo, deslizando suavemente.
  //   Parado, ele passeia devagar em volta da foto.
  useEffect(() => {
    const frameEl = frameRef.current
    if (!frameEl) return
    let frame = 0
    let last = performance.now()
    let glow = 0
    let accent = 0
    let lightX = 0.5
    let lightY = 0
    let pointer: { x: number; y: number; time: number } | null = null
    let orbit = 0

    const onPointer = (event: PointerEvent) => {
      const rect = frameEl.getBoundingClientRect()
      pointer = {
        x: (event.clientX - rect.left) / rect.width,
        y: (event.clientY - rect.top) / rect.height,
        time: performance.now(),
      }
    }
    window.addEventListener('pointermove', onPointer, { passive: true })
    window.addEventListener('pointerdown', onPointer, { passive: true })

    // Suavização independente da taxa de quadros: quanto `value` anda até
    // `target` em `dt` segundos, com constante de tempo `tau`.
    const ease = (value: number, target: number, tau: number, dt: number) =>
      value + (target - value) * (1 - Math.exp(-dt / tau))

    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const { energy, beat } = getMusicPulse()

      // Reforço da batida: entra rápido, some devagar.
      accent = Math.max(accent * Math.exp(-dt / 0.35), beat > 0.35 ? beat : 0)
      const target = Math.min(1, energy * energy * 0.6 + accent * 0.5)
      glow = ease(glow, target, target > glow ? 0.15 : 0.9, dt)

      // Para onde a luz vai: o ponteiro (por 4 s depois do último movimento) ou
      // um passeio lento em volta da moldura.
      let tx: number
      let ty: number
      if (pointer && now - pointer.time < 4000) {
        tx = pointer.x
        ty = pointer.y
      } else {
        orbit += dt * (0.12 + glow * 0.25)
        tx = 0.5 + Math.cos(orbit) * 0.7
        ty = 0.5 + Math.sin(orbit) * 0.7
      }
      lightX = ease(lightX, tx, 0.35, dt)
      lightY = ease(lightY, ty, 0.35, dt)

      frameEl.style.setProperty('--glow', glow.toFixed(3))
      frameEl.style.setProperty('--lx', `${(lightX * 100).toFixed(1)}%`)
      frameEl.style.setProperty('--ly', `${(lightY * 100).toFixed(1)}%`)
      frame = window.requestAnimationFrame(loop)
    }
    frame = window.requestAnimationFrame(loop)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('pointerdown', onPointer)
    }
  }, [getMusicPulse])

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
          <div ref={frameRef} className="hero__frame" onClick={onTap}>
            {/* Luz ambiente: a própria foto, bem desfocada, atrás dela — como a luz
                que uma tela joga na parede. Cresce e clareia com a música. */}
            <img className="hero__ambient" src={src} alt="" aria-hidden draggable={false} />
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
            <span className="hero__edge" aria-hidden />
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
              <HeartIcon filled={liked} />
            </button>
          </figcaption>
        </div>
      </figure>
    </section>
  )
}
