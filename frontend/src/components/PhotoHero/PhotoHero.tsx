import { flushSync } from 'react-dom'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useLike } from '../../hooks/useLike'
import { HeartIcon } from '../Icons/Icons'
import { Palette } from '../Palette/Palette'
import { SoundLine } from '../SoundLine/SoundLine'
import type { Photo } from '../../config/photos'
import './PhotoHero.css'

type Props = {
  photo: Photo
  /** Posição da foto na galeria (0, 1, 2...) e total de fotos. */
  index: number
  total: number
  onPrev: () => void
  onNext: () => void
  /** Vai direto para a foto `index` (miniaturas). */
  onSelect: (index: number) => void
  /** Todas as fotos: miniatura (fileira de prévias) e imagem cheia (carrossel). */
  thumbs: { id: string; src: string; full: string; alt: string }[]
  /** A música está tocando (com som)? Sem música, as animações descansam. */
  musicOn: boolean
  title: string
  /** Leitura dos graves da música agora (energia e batida, 0 a 1). */
  getMusicPulse: () => { energy: number; beat: number }
  /** Espectro da música, para a linha de som. */
  getSpectrum: (out: Float32Array) => boolean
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

/** As `count` cores mais presentes na foto (agrupando tons parecidos), em hex. */
function dominantColors(img: HTMLImageElement, count = 5) {
  try {
    const size = 48
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0, size, size)
    const data = ctx.getImageData(0, 0, size, size).data
    // Agrupa em "baldes" de cor (16 níveis por canal) e soma as cores de cada um.
    const buckets = new Map<number, { n: number; r: number; g: number; b: number }>()
    for (let i = 0; i < data.length; i += 4) {
      const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4)
      const bucket = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 }
      bucket.n++
      bucket.r += data[i]
      bucket.g += data[i + 1]
      bucket.b += data[i + 2]
      buckets.set(key, bucket)
    }
    const sorted = [...buckets.values()]
      .sort((a, b) => b.n - a.n)
      .map((b) => [b.r / b.n, b.g / b.n, b.b / b.n])
    // Pega as mais frequentes, pulando as muito parecidas com uma já escolhida.
    const picked: number[][] = []
    for (const c of sorted) {
      if (picked.every((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) > 48))
        picked.push(c)
      if (picked.length === count) break
    }
    return picked.map(
      (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''),
    )
  } catch {
    return []
  }
}

/** "Filmes": jeitos de revelar a foto, só com filtros de cor. */
const FILMS = [
  { id: 'original', label: 'Original', filter: 'saturate(1)' },
  {
    id: 'portra',
    label: 'Portra',
    filter: 'sepia(0.2) saturate(1.15) contrast(0.95) brightness(1.05) hue-rotate(-8deg)',
  },
  { id: 'pb', label: 'P&B', filter: 'grayscale(1) contrast(1.15) brightness(1.02)' },
  { id: 'fuji', label: 'Fuji', filter: 'saturate(1.3) contrast(1.06) hue-rotate(8deg)' },
  {
    id: 'cine',
    label: 'Cine',
    filter: 'contrast(1.15) saturate(0.8) sepia(0.15) brightness(0.95)',
  },
] as const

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

const DOUBLE_TAP_MS = 450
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

const SWIPE_DISTANCE = 60

export function PhotoHero({
  photo,
  index,
  total,
  onPrev,
  onNext,
  onSelect,
  thumbs,
  musicOn,
  title,
  getMusicPulse,
  getSpectrum,
}: Props) {
  const { id, src, alt, width, height, caption, meta } = photo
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
  const [entered, setEntered] = useState(false)
  const [palette, setPalette] = useState<string[]>([])
  const [film, setFilm] = useState(0)
  const likeButtonRef = useRef<HTMLButtonElement>(null)

  // Depois da entrada, as animações saem e os efeitos (filme, luz) assumem.
  useEffect(() => {
    if (!loaded) return
    const timer = window.setTimeout(() => setEntered(true), 4300)
    return () => window.clearTimeout(timer)
  }, [loaded])

  const nextFilm = () => setFilm((f) => (f + 1) % FILMS.length)

  // Entrada cinematográfica: só começa quando a foto terminou de carregar.
  const onPhotoLoad = () => {
    const img = photoRef.current
    if (!img) return
    heroRef.current?.style.setProperty('--glow-color', averageColor(img))
    setPalette(dominantColors(img))
    setLoaded(true)
  }
  // ---------- Troca de foto: carrossel (com o dedo/mouse, setas, teclado) ----------
  // As fotos vizinhas ficam logo fora da tela, uma de cada lado. Arrastando, a
  // fileira inteira acompanha o dedo e a próxima foto já vem entrando; ao soltar,
  // a fileira continua o movimento na mesma velocidade até a nova foto chegar ao
  // centro. Aí a troca acontece sem nenhum salto (a foto que chegou é a mesma).
  const slideRef = useRef<HTMLDivElement>(null)
  const sliding = useRef(false)
  const arrived = useRef(false) // a troca terminou: zera a posição sem animar
  const drag = useRef<{
    x: number
    y: number
    dx: number
    on: boolean
    samples: { t: number; x: number }[]
  } | null>(null)
  const dragged = useRef(false) // houve arraste: o clique seguinte não é toque
  const [peek, setPeek] = useState<{ prev: number; next: number } | null>(null)
  const prevIndex = (index - 1 + total) % total
  const nextIndex = (index + 1) % total
  const prevPeek = peek?.prev ?? prevIndex
  const nextPeek = peek?.next ?? nextIndex

  /** Distância até a foto vizinha: ela começa logo depois da borda da tela. */
  const peekOffset = () => {
    const w = slideRef.current?.offsetWidth ?? 300
    return w + Math.max(24, (window.innerWidth - w) / 2 + 8)
  }
  const setX = (x: number, transition = '') => {
    const el = slideRef.current
    if (!el) return
    el.style.transition = transition
    el.style.transform = x ? `translate3d(${x}px,0,0)` : ''
  }

  /** Desliza a fileira até a vizinha (`dir` 1 = próxima) e então troca. */
  const go = (dir: 1 | -1, navigate: () => void, fromX = 0, speed = 0) => {
    if (sliding.current) return
    sliding.current = true
    const offset = peekOffset()
    const target = -dir * offset
    const remaining = Math.abs(target - fromX)
    // Solto rápido: continua na velocidade do dedo. Por botão: um deslizar calmo.
    const ms = speed ? Math.max(160, Math.min(420, remaining / Math.max(speed, 1.1))) : 520
    const easing = speed ? 'cubic-bezier(.15,.6,.3,1)' : 'cubic-bezier(.6,0,.25,1)'
    setX(target, `transform ${ms}ms ${easing}`)
    window.setTimeout(() => {
      arrived.current = true
      navigate()
    }, ms)
  }
  const goNext = () => go(1, onNext)
  const goPrev = () => go(-1, onPrev)
  const goTo = (i: number) => {
    if (i === index || sliding.current) return
    const dir = i > index ? 1 : -1
    // A foto escolhida entra pelo lado certo, mesmo que não seja a vizinha.
    flushSync(() =>
      setPeek(dir === 1 ? { prev: prevIndex, next: i } : { prev: i, next: nextIndex }),
    )
    go(dir, () => onSelect(i))
  }

  // Foto nova no lugar: volta a fileira para o centro sem animar (é a mesma imagem).
  useLayoutEffect(() => {
    if (!arrived.current) return
    arrived.current = false
    setX(0, 'none')
    setPeek(null)
    sliding.current = false
  }, [id])

  // Arrastar: a fileira acompanha o dedo; soltou longe (ou rápido), troca; senão volta.
  const onFramePointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    dragged.current = false
    if (sliding.current) return
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      dx: 0,
      on: false,
      samples: [{ t: performance.now(), x: event.clientX }],
    }
  }
  const onFramePointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current
    if (!d) return
    const dx = event.clientX - d.x
    const dy = event.clientY - d.y
    if (!d.on) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return
      d.on = true
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    d.dx = dx
    const now = performance.now()
    d.samples.push({ t: now, x: event.clientX })
    while (d.samples.length > 2 && now - d.samples[0].t > 100) d.samples.shift()
    setX(dx)
  }
  const onFramePointerUp = () => {
    const d = drag.current
    drag.current = null
    if (!d?.on) return
    dragged.current = true
    // Velocidade dos últimos ~100 ms (px/ms, com sinal).
    const first = d.samples[0]
    const last = d.samples[d.samples.length - 1]
    const velocity = (last.x - first.x) / Math.max(1, last.t - first.t)
    const fling = Math.abs(velocity) > 0.35 && Math.sign(velocity) === Math.sign(d.dx)
    if (Math.abs(d.dx) > SWIPE_DISTANCE || fling) {
      const dir = d.dx < 0 ? 1 : -1
      go(dir, dir === 1 ? onNext : onPrev, d.dx, Math.abs(velocity))
    } else {
      setX(0, 'transform 360ms cubic-bezier(.2,.8,.2,1)')
    }
  }

  // Atalhos ← e → trocam de foto.
  const navRef = useRef({ goNext, goPrev })
  useEffect(() => {
    navRef.current = { goNext, goPrev }
  })
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === 'ArrowRight') navRef.current.goNext()
      if (event.key === 'ArrowLeft') navRef.current.goPrev()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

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

  // Atalhos: L curte/descurte, F troca o filme.
  const likeRef = useRef<() => void>(() => {})
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === 'l') likeRef.current()
      if (key === 'f') nextFilm()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const onLikeButton = () => {
    if (!liked) addBurst(setButtonBursts, '50%', '50%', 10, 34)
    toggle()
  }
  useEffect(() => {
    likeRef.current = onLikeButton
  })

  // Tudo que se mexe na tela, num só laço por quadro. Para poupar bateria:
  // - só roda quando há algo acontecendo (música tocando, mouse/dedo se mexendo
  //   ou animação ainda assentando); parado, o laço dorme;
  // - no celular, atualiza a 30 quadros por segundo;
  // - só mexe em transform/opacity (baratos) e em variáveis da moldura, nunca em
  //   desfoques grandes.
  // O que se mexe:
  // - Luz: respira com o grave da música e ganha um reforço nas batidas e nos toques.
  // - Foto: inclina levemente na direção do mouse/dedo, com um reflexo que acompanha.
  // - Fundo: desliza um pouco no sentido oposto (profundidade).
  // - Borda: um ponto de luz passeia em volta da foto enquanto a música toca.
  const wakeRef = useRef<() => void>(() => {})
  const musicOnRef = useRef(musicOn)
  useEffect(() => {
    musicOnRef.current = musicOn
    wakeRef.current()
  }, [musicOn])

  useEffect(() => {
    const heroEl = heroRef.current
    const frameEl = frameRef.current
    const backdropEl = heroEl?.querySelector<HTMLElement>('.hero__backdrop')
    if (!heroEl || !frameEl || !backdropEl) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const minFrameMs = window.matchMedia('(pointer: coarse)').matches ? 32 : 0

    let frame = 0
    let running = false
    let last = performance.now()
    let lastDraw = 0
    let glow = 0
    let accent = 0
    let orbit = 0
    const cur = { lx: 0.5, ly: 0, rx: 0, ry: 0, px: 0, py: 0 }
    // Ponteiro já convertido: em relação à foto (0–1) e ao centro da tela (-1 a 1)
    let pointer: { fx: number; fy: number; vx: number; vy: number; time: number } | null = null
    const clamp = (v: number) => Math.max(-1, Math.min(1, v))

    const onPointer = (event: PointerEvent) => {
      const f = frameEl.getBoundingClientRect()
      pointer = {
        fx: (event.clientX - f.left) / f.width,
        fy: (event.clientY - f.top) / f.height,
        vx: clamp((event.clientX - window.innerWidth / 2) / (window.innerWidth / 2)),
        vy: clamp((event.clientY - window.innerHeight / 2) / (window.innerHeight / 2)),
        time: performance.now(),
      }
      wake()
    }

    // Suavização independente da taxa de quadros (constante de tempo `tau`, em s).
    const ease = (value: number, target: number, tau: number, dt: number) =>
      value + (target - value) * (1 - Math.exp(-dt / tau))

    const loop = (now: number) => {
      if (minFrameMs && now - lastDraw < minFrameMs) {
        frame = window.requestAnimationFrame(loop)
        return
      }
      lastDraw = now
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const music = musicOnRef.current

      // Luz
      const { energy, beat } = getMusicPulse()
      accent = Math.max(accent * Math.exp(-dt / 0.35), beat > 0.35 ? beat : 0)
      boost.current *= Math.exp(-dt / 0.5)
      const target = Math.min(1, energy * energy * 0.5 + accent * 0.35 + boost.current)
      glow = ease(glow, target, target > glow ? 0.12 : 0.9, dt)

      const active = !!pointer && now - pointer.time < 2500
      if (music) orbit += dt * (0.12 + glow * 0.25)
      cur.lx = ease(cur.lx, 0.5 + Math.cos(orbit) * 0.7, 0.3, dt)
      cur.ly = ease(cur.ly, 0.5 + Math.sin(orbit) * 0.7, 0.3, dt)

      const tiltX = active && !reduceMotion ? clamp((pointer!.fx - 0.5) * 2) : 0
      const tiltY = active && !reduceMotion ? clamp((pointer!.fy - 0.5) * 2) : 0
      cur.ry = ease(cur.ry, tiltX * 4, active ? 0.25 : 0.8, dt)
      cur.rx = ease(cur.rx, -tiltY * 3, active ? 0.25 : 0.8, dt)
      cur.px = ease(cur.px, reduceMotion || !pointer ? 0 : pointer.vx, 0.6, dt)
      cur.py = ease(cur.py, reduceMotion || !pointer ? 0 : pointer.vy, 0.6, dt)

      frameEl.style.setProperty('--glow', glow.toFixed(3))
      frameEl.style.setProperty('--lx', `${(cur.lx * 100).toFixed(1)}%`)
      frameEl.style.setProperty('--ly', `${(cur.ly * 100).toFixed(1)}%`)
      frameEl.style.setProperty('--rx', `${cur.rx.toFixed(2)}deg`)
      frameEl.style.setProperty('--ry', `${cur.ry.toFixed(2)}deg`)
      backdropEl.style.transform = `translate3d(${(cur.px * -14).toFixed(1)}px, ${(cur.py * -14).toFixed(1)}px, 0) scale(1.12)`

      // Dorme quando não há música, ninguém mexeu há um tempo e tudo assentou.
      const settled =
        glow < 0.01 && Math.abs(cur.rx) < 0.02 && Math.abs(cur.ry) < 0.02 && boost.current < 0.01
      if (!music && !active && settled) {
        running = false
        return
      }
      frame = window.requestAnimationFrame(loop)
    }

    const wake = () => {
      if (running) return
      running = true
      last = performance.now()
      frame = window.requestAnimationFrame(loop)
    }
    wakeRef.current = wake

    window.addEventListener('pointermove', onPointer, { passive: true })
    window.addEventListener('pointerdown', onPointer, { passive: true })
    wake()
    return () => {
      running = false
      wakeRef.current = () => {}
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
    wakeRef.current()
  }

  // Usa o evento de clique (cada toque no celular gera um): é o mais confiável
  // no iPhone. Dois cliques próximos, em menos de 400 ms, contam como toque duplo.

  const onTap = (event: MouseEvent<HTMLElement>) => {
    if (dragged.current) return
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
      className={`hero ${loaded ? 'is-loaded' : ''} ${entered ? 'is-entered' : ''} ${''}`}
      style={{ '--film': FILMS[film].filter } as CSSProperties}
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
        Nº {String(index + 1).padStart(3, '0')}
      </span>

      <figure className="hero__figure">
        <div className="hero__card">
          <div ref={slideRef} className="hero__slide">
            <div
              ref={frameRef}
              className="hero__frame"
              onClick={onTap}
              onPointerDown={onFramePointerDown}
              onPointerMove={onFramePointerMove}
              onPointerUp={onFramePointerUp}
              onPointerCancel={onFramePointerUp}
            >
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
            {/* Vizinhas, fora da tela até alguém arrastar */}
            {total > 1 && (
              <>
                <img
                  className="hero__peek hero__peek--prev"
                  src={thumbs[prevPeek].full}
                  alt=""
                  aria-hidden
                  draggable={false}
                />
                <img
                  className="hero__peek hero__peek--next"
                  src={thumbs[nextPeek].full}
                  alt=""
                  aria-hidden
                  draggable={false}
                />
              </>
            )}
          </div>

          <SoundLine getSpectrum={getSpectrum} active={musicOn} />

          <figcaption className="hero__caption">
            <span>{caption}</span>
            <Palette colors={palette} />
            <button
              type="button"
              ref={likeButtonRef}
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
            <span>{meta}</span>
            <span className="hero__nav">
              <button type="button" onClick={goPrev} aria-label="Foto anterior">
                ‹
              </button>
              {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
              <button type="button" onClick={goNext} aria-label="Próxima foto">
                ›
              </button>
            </span>
          </div>
          <div className="hero__tools">
            <div className="hero__thumbs" aria-label="Fotos">
              {thumbs.map((t, i) => (
                <button
                  key={t.id}
                  type="button"
                  className={`hero__thumb ${i === index ? 'is-active' : ''}`}
                  onClick={() => goTo(i)}
                  aria-label={`Foto ${i + 1}: ${t.alt}`}
                  aria-current={i === index}
                >
                  <img src={t.src} alt="" width={24} height={32} loading="lazy" draggable={false} />
                </button>
              ))}
            </div>
            <div className="hero__films" role="radiogroup" aria-label="Filme">
              {FILMS.map((f, i) => (
                <button
                  key={f.id}
                  type="button"
                  role="radio"
                  aria-checked={film === i}
                  className={`hero__film ${film === i ? 'is-active' : ''}`}
                  onClick={() => setFilm(i)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </figure>
    </section>
  )
}
