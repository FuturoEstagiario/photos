import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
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

type Particle = { dx: number; dy: number; size: number; delay: number; duration: number }
type Burst = { id: number; x: number | string; y: number | string; particles: Particle[] }

/** Partículas de luz que se espalham em todas as direções a partir de um ponto. */
function makeParticles(count: number, distance: number): Particle[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.6
    const d = distance * (0.55 + Math.random() * 0.6)
    return {
      dx: Math.cos(angle) * d,
      dy: Math.sin(angle) * d - distance * 0.15, // leve tendência para cima
      size: 4 + Math.random() * 5,
      delay: Math.random() * 0.08,
      duration: 0.8 + Math.random() * 0.5,
    }
  })
}

function BurstView({ burst }: { burst: Burst }) {
  return (
    <span className="burst" style={{ left: burst.x, top: burst.y }} aria-hidden>
      {burst.particles.map((p, i) => (
        <i
          key={i}
          style={
            {
              '--dx': `${p.dx}px`,
              '--dy': `${p.dy}px`,
              '--size': `${p.size}px`,
              animationDelay: `${p.delay}s`,
              animationDuration: `${p.duration}s`,
            } as CSSProperties
          }
        />
      ))}
    </span>
  )
}

type Heart = { id: number; x: number; y: number }

/** Hora atual de Curitiba (atualiza a cada 20 s). */
function useCuritibaTime() {
  const format = () =>
    new Intl.DateTimeFormat('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Sao_Paulo',
    }).format(new Date())
  const [time, setTime] = useState(format)
  useEffect(() => {
    const timer = window.setInterval(() => setTime(format()), 20_000)
    return () => window.clearInterval(timer)
  }, [])
  return time
}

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

type Ripple = { id: number; x: number; y: number }

export function PhotoHero({ id, src, alt, width, height, title, caption, getMusicPulse }: Props) {
  const heroRef = useRef<HTMLElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const lastTap = useRef<{ time: number; x: number; y: number } | null>(null)
  const boost = useRef(0) // brilho extra quando a pessoa toca na tela
  const [hearts, setHearts] = useState<Heart[]>([])
  const [ripples, setRipples] = useState<Ripple[]>([])
  const [bursts, setBursts] = useState<Burst[]>([])
  const [buttonBursts, setButtonBursts] = useState<Burst[]>([])
  const [loaded, setLoaded] = useState(false)
  const photoRef = useRef<HTMLImageElement>(null)
  const { liked, like, toggle } = useLike(id)
  const time = useCuritibaTime()

  // Entrada cinematográfica: só começa quando a foto terminou de carregar.
  const onPhotoLoad = () => {
    const img = photoRef.current
    if (!img) return
    heroRef.current?.style.setProperty('--glow-color', averageColor(img))
    setLoaded(true)
  }
  useEffect(() => {
    // Foto já em cache: o evento de carregamento pode ter passado antes do React.
    if (photoRef.current?.complete && photoRef.current.naturalWidth) onPhotoLoad()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const addBurst = (
    setter: typeof setBursts,
    x: number | string,
    y: number | string,
    count: number,
    distance: number,
  ) => {
    const burst = {
      id: performance.now() + Math.random(),
      x,
      y,
      particles: makeParticles(count, distance),
    }
    setter((list) => [...list, burst])
    window.setTimeout(() => setter((list) => list.filter((b) => b.id !== burst.id)), 1500)
  }

  const onLikeButton = () => {
    if (!liked) addBurst(setButtonBursts, '50%', '50%', 10, 34)
    toggle()
  }

  // Tudo que se mexe na tela, num só laço por quadro (fluido e leve):
  // - Luz: respira com o grave da música e ganha um reforço nas batidas e nos toques.
  // - Foto: inclina levemente na direção do mouse/dedo (efeito 3D), com um reflexo
  //   que acompanha; solta, volta devagar ao centro.
  // - Fundo: desliza um pouco no sentido oposto (profundidade).
  // - Borda: um ponto de luz passeia devagar em volta da foto.
  useEffect(() => {
    const heroEl = heroRef.current
    const frameEl = frameRef.current
    if (!heroEl || !frameEl) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let frame = 0
    let last = performance.now()
    let glow = 0
    let accent = 0
    let orbit = 0
    // Valores atuais (suavizados)
    const cur = { lx: 0.5, ly: 0, rx: 0, ry: 0, px: 0, py: 0 }
    let pointer: { x: number; y: number; time: number } | null = null

    const onPointer = (event: PointerEvent) => {
      pointer = { x: event.clientX, y: event.clientY, time: performance.now() }
    }
    window.addEventListener('pointermove', onPointer, { passive: true })
    window.addEventListener('pointerdown', onPointer, { passive: true })

    // Suavização independente da taxa de quadros (constante de tempo `tau`, em s).
    const ease = (value: number, target: number, tau: number, dt: number) =>
      value + (target - value) * (1 - Math.exp(-dt / tau))
    const clamp = (v: number) => Math.max(-1, Math.min(1, v))

    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now

      // Luz
      const { energy, beat } = getMusicPulse()
      accent = Math.max(accent * Math.exp(-dt / 0.35), beat > 0.35 ? beat : 0)
      boost.current *= Math.exp(-dt / 0.5)
      const target = Math.min(1, energy * energy * 0.5 + accent * 0.35 + boost.current)
      glow = ease(glow, target, target > glow ? 0.12 : 0.9, dt)

      const frameRect = frameEl.getBoundingClientRect()
      const heroRect = heroEl.getBoundingClientRect()
      const active = pointer && now - pointer.time < 2500

      // Posição do ponteiro em relação à foto (0–1) e ao centro da tela (-1 a 1)
      let fx = 0.5
      let fy = 0.5
      let vx = 0
      let vy = 0
      if (pointer) {
        fx = (pointer.x - frameRect.left) / frameRect.width
        fy = (pointer.y - frameRect.top) / frameRect.height
        vx = clamp((pointer.x - heroRect.width / 2) / (heroRect.width / 2))
        vy = clamp((pointer.y - heroRect.height / 2) / (heroRect.height / 2))
      }

      // Borda: o ponto de luz passeia devagar em volta da foto (mais rápido
      // quando a música está forte).
      orbit += dt * (0.12 + glow * 0.25)
      const tx = 0.5 + Math.cos(orbit) * 0.7
      const ty = 0.5 + Math.sin(orbit) * 0.7
      cur.lx = ease(cur.lx, tx, 0.3, dt)
      cur.ly = ease(cur.ly, ty, 0.3, dt)

      // Inclinação da foto e profundidade do fundo
      const tiltX = active && !reduceMotion ? clamp((fx - 0.5) * 2) : 0
      const tiltY = active && !reduceMotion ? clamp((fy - 0.5) * 2) : 0
      cur.ry = ease(cur.ry, tiltX * 4, active ? 0.25 : 0.8, dt)
      cur.rx = ease(cur.rx, -tiltY * 3, active ? 0.25 : 0.8, dt)
      cur.px = ease(cur.px, reduceMotion ? 0 : vx, 0.6, dt)
      cur.py = ease(cur.py, reduceMotion ? 0 : vy, 0.6, dt)

      heroEl.style.setProperty('--glow', glow.toFixed(3))
      heroEl.style.setProperty('--px', cur.px.toFixed(3))
      heroEl.style.setProperty('--py', cur.py.toFixed(3))
      frameEl.style.setProperty('--lx', `${(cur.lx * 100).toFixed(1)}%`)
      frameEl.style.setProperty('--ly', `${(cur.ly * 100).toFixed(1)}%`)
      frameEl.style.setProperty('--rx', `${cur.rx.toFixed(2)}deg`)
      frameEl.style.setProperty('--ry', `${cur.ry.toFixed(2)}deg`)
      frame = window.requestAnimationFrame(loop)
    }
    frame = window.requestAnimationFrame(loop)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('pointerdown', onPointer)
    }
  }, [getMusicPulse])

  // Toque na tela (fora dos botões): uma onda de luz sai do ponto tocado e a luz
  // da moldura dá um brilho extra.
  const onHeroPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('button, a')) return
    const rect = event.currentTarget.getBoundingClientRect()
    const ripple = {
      id: performance.now(),
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    }
    setRipples((list) => [...list.slice(-4), ripple])
    window.setTimeout(() => setRipples((list) => list.filter((r) => r.id !== ripple.id)), 1300)
    boost.current = Math.min(0.4, boost.current + 0.2)
  }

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
      addBurst(setBursts, x, y, 22, 110)
      lastTap.current = null
    } else {
      lastTap.current = { time: now, x, y }
    }
  }

  return (
    <section
      ref={heroRef}
      className={`hero ${loaded ? 'is-loaded' : ''}`}
      onPointerDown={onHeroPointerDown}
    >
      {/* Fundo: a própria foto, desfocada e escurecida, para a moldura combinar com ela. */}
      <div className="hero__backdrop" style={{ backgroundImage: `url(${src})` }} aria-hidden />
      {ripples.map((ripple) => (
        <span
          key={ripple.id}
          className="hero__ripple"
          style={{ left: ripple.x, top: ripple.y }}
          aria-hidden
        />
      ))}

      <header className="hero__header">
        <h1>{title}</h1>
        <span className="hero__place">
          Curitiba, PR <span className="hero__dot">·</span> {time}
        </span>
      </header>

      {/* Textos verticais nas laterais, estilo revista. */}
      <span className="hero__side hero__side--left" aria-hidden>
        Curitiba — 2026
      </span>
      <span className="hero__side hero__side--right" aria-hidden>
        Nº 001
      </span>

      <figure className="hero__figure">
        <div className="hero__card">
          <div ref={frameRef} className="hero__frame" onClick={onTap}>
            {/* Luz ambiente: a própria foto, bem desfocada, atrás dela — como a luz
                que uma tela joga na parede. Cresce e clareia com a música. */}
            <img className="hero__ambient" src={src} alt="" aria-hidden draggable={false} />
            <img
              ref={photoRef}
              onLoad={onPhotoLoad}
              className="hero__photo"
              src={src}
              alt={alt}
              width={width}
              height={height}
              draggable={false}
            />
            <span className="hero__glow" aria-hidden />
            <span className="hero__edge" aria-hidden />
            <span className="hero__sheen" aria-hidden />
            {hearts.map((heart) => (
              <span
                key={heart.id}
                className="hero__heart"
                style={{ left: heart.x, top: heart.y }}
                aria-hidden
              >
                <HeartIcon size={88} strokeWidth={1} />
              </span>
            ))}
            {bursts.map((burst) => (
              <BurstView key={burst.id} burst={burst} />
            ))}
          </div>

          <figcaption className="hero__caption">
            <span>{caption}</span>
            <button
              type="button"
              className={`hero__like ${liked ? 'is-liked' : ''}`}
              onClick={onLikeButton}
              aria-pressed={liked}
              aria-label={liked ? 'Descurtir foto' : 'Curtir foto'}
            >
              <HeartIcon filled={liked} />
              {buttonBursts.map((burst) => (
                <BurstView key={burst.id} burst={burst} />
              ))}
            </button>
          </figcaption>
          <div className="hero__meta">
            <span>iPhone · 24 mm · f/1.8 · 1/500 s · dez 2026</span>
            <span>01 / 01</span>
          </div>
        </div>
      </figure>
    </section>
  )
}
