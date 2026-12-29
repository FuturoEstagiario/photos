import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useLike } from '../../hooks/useLike'
import { HeartIcon, ZoomIcon } from '../Icons/Icons'
import PulseHeart from '../PulseHeart/PulseHeart'
import { Palette } from '../Palette/Palette'
import { PhotoZoom } from '../PhotoZoom/PhotoZoom'
import { SoundLine } from '../SoundLine/SoundLine'
import { blurOf, corsFor, type Photo } from '../../config/photos'
import { PhotoInfo } from '../PhotoInfo/PhotoInfo'
import { FlexRibbon, type RibbonCard } from './flexRibbon'
import {
  LAYOUTS,
  ORDER,
  SIDE_LAYOUTS,
  dragStep,
  isVertical,
  mixPlace,
  placeOf,
  readLayout,
  saveLayout,
  wrapFade,
  type LayoutId,
  type Place,
} from './layouts'
import { isTyping } from '../../utils/typing'
import { decorFrame, livelyFrame } from '../../utils/decorFrame'
import { AUTO_TIMES, readAutoTime, saveAutoTime } from './autoTime'
import { Backdrop } from './Backdrop'
import { HeroPick } from './HeroPick'
import './PhotoHero.css'

type Props = {
  /** Todas as fotos da galeria, na ordem do carrossel. */
  photos: Photo[]
  /** Foto atual (posição na galeria: 0, 1, 2...). */
  index: number
  /** A foto atual mudou (arrastando, setas, miniaturas ou teclado). */
  onSelect: (index: number) => void
  /** A música está tocando (com som)? Sem música, as animações descansam. */
  musicOn: boolean
  title: string
  /** Leitura dos graves da música agora (energia e batida, 0 a 1). */
  getMusicPulse: () => { energy: number; beat: number }
  /** Espectro da música, para a linha de som. */
  getSpectrum: (out: Float32Array) => boolean
  /** A pessoa já passou pela tela de abertura? A entrada só começa depois disso. */
  started: boolean
  /** Pessoas com o site aberto agora (null/0: não mostra). */
  online?: number | null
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

// Canvas pequeno para ler as cores, reaproveitado e "de leitura": sem isso o
// navegador desenhava na placa de vídeo e parava tudo para trazer os pixels de
// volta (~60 ms travando a cada foto nova, ~230 ms num celular mais lento).
let colorCanvas: CanvasRenderingContext2D | null = null
function colorContext(size: number) {
  if (!colorCanvas) {
    const canvas = document.createElement('canvas')
    colorCanvas = canvas.getContext('2d', { willReadFrequently: true })!
  }
  colorCanvas.canvas.width = colorCanvas.canvas.height = size
  return colorCanvas
}

/** As `count` cores mais presentes na foto (agrupando tons parecidos), em hex. */
function dominantColors(img: HTMLImageElement, count = 5) {
  try {
    const size = 48
    const ctx = colorContext(size)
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

/** Dois quadros sobrepostos: "layout". */
const LayoutIcon = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinejoin="round"
    aria-hidden
  >
    <rect x="3" y="3" width="12" height="12" rx="2.5" />
    <rect x="9" y="9" width="12" height="12" rx="2.5" opacity="0.55" />
  </svg>
)

/** "Filmes": jeitos de revelar a foto, só com filtros de cor. */
const FILMS = [
  { id: 'original', label: 'Original', filter: 'none' },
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
    const ctx = colorContext(8)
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

/** Versões já desfocadas da foto (geradas de antemão: desfocar na hora pesa no celular). */

export function PhotoHero({
  photos,
  index,
  onSelect,
  musicOn,
  title,
  getMusicPulse,
  getSpectrum,
  started,
  online,
}: Props) {
  const total = photos.length
  const { id, caption } = photos[index]
  const heroRef = useRef<HTMLElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const lastTap = useRef<{ time: number; x: number; y: number } | null>(null)
  const boost = useRef(0) // brilho extra quando a pessoa toca na tela
  const [hearts, setHearts] = useState<Heart[]>([])
  const [ripples, setRipples] = useState<Ripple[]>([])
  const [bursts, setBursts] = useState<Burst[]>([])
  const [buttonBursts, setButtonBursts] = useState<Burst[]>([])
  const [loaded, setLoaded] = useState(false)
  const photoRefs = useRef<(HTMLImageElement | null)[]>([])
  const { liked, count: likeCount, like, toggle } = useLike(id)
  const time = useCuritibaTime()
  const [entered, setEntered] = useState(false)
  const [palette, setPalette] = useState<string[]>([])
  const [film, setFilm] = useState(0)

  // Depois da entrada, as animações saem e os efeitos (filme, luz) assumem.
  useEffect(() => {
    if (!loaded || !started) return
    const timer = window.setTimeout(() => setEntered(true), 4300)
    return () => window.clearTimeout(timer)
  }, [loaded, started])

  // Troca de filme animada: a foto com o filme antigo fica por cima e é
  // "varrida" para o lado por um feixe de luz, revelando o filme novo.
  const [filmSwap, setFilmSwap] = useState<{ id: number; filter: string; dir: 1 | -1 } | null>(null)
  const filmRef = useRef(film)
  const swapTimer = useRef(0)
  const changeFilm = (next: number) => {
    const current = filmRef.current
    if (next === current) return
    filmRef.current = next
    setFilmSwap({
      id: performance.now(),
      filter: FILMS[current].filter,
      dir: next > current ? 1 : -1,
    })
    setFilm(next)
    window.clearTimeout(swapTimer.current)
    swapTimer.current = window.setTimeout(() => setFilmSwap(null), 950)
  }
  const nextFilm = () => changeFilm((filmRef.current + 1) % FILMS.length)

  // ---------- Zoom ----------
  // Abre a foto em tela cheia para aproximar (botão da lupa, tecla Z ou pinça
  // com dois dedos em cima da foto).
  const [zoom, setZoom] = useState<DOMRect | null>(null)
  const [zoomOpen, setZoomOpen] = useState(false)
  const openZoom = () => {
    const img = frameRef.current?.querySelector<HTMLImageElement>('.hero__photo')
    setZoom(img?.getBoundingClientRect() ?? null)
    setZoomOpen(true)
  }
  const openZoomRef = useRef(openZoom)
  useEffect(() => {
    openZoomRef.current = openZoom
  })
  const touches = useRef(new Set<number>())

  // Marcador do filme escolhido: uma pílula que desliza até o botão ativo.
  const filmsRef = useRef<HTMLDivElement>(null)
  const [filmThumb, setFilmThumb] = useState<{ x: number; w: number } | null>(null)
  useLayoutEffect(() => {
    const measure = () => {
      const btn = filmsRef.current?.children[film + 1] as HTMLElement | undefined
      if (btn) setFilmThumb({ x: btn.offsetLeft, w: btn.offsetWidth })
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [film])

  // Cores da foto (luz da moldura e paleta). A primeira foto carregada também
  // dá a largada na entrada cinematográfica.
  // As cores de cada foto são lidas uma vez só e guardadas (ler pixels no fim
  // de cada passada travava o último quadro da animação).
  const colorCache = useRef(new Map<string, { glow: string; palette: string[] }>())
  // foto parada no centro (para não pintar as cores de uma foto que já passou)
  const settledRef = useRef(index)
  const showColors = (colors: { glow: string; palette: string[] }) => {
    heroRef.current?.style.setProperty('--glow-color', colors.glow)
    setPalette(colors.palette)
  }
  const readColors = (img: HTMLImageElement | null | undefined) => {
    if (!img?.complete || !img.naturalWidth) return
    // a foto já está na tela: a entrada não espera pelas cores
    setLoaded(true)
    const src = img.src
    const cached = colorCache.current.get(src)
    if (cached) return showColors(cached)
    // As cores saem da miniatura (96 px), não da foto grande: ler a foto
    // inteira travava a tela a cada foto nova. De outro endereço (prévia de
    // testes), a miniatura é pedida com CORS num endereço próprio (?cores) para
    // não reaproveitar a cópia comum do cache — com ela o navegador bloqueava.
    const thumbSrc = photos[photoRefs.current.indexOf(img)]?.thumb
    const copy = new Image()
    const cors = corsFor(thumbSrc ?? src)
    if (cors) copy.crossOrigin = cors
    copy.decoding = 'async'
    copy.onload = () => {
      const colors = { glow: averageColor(copy), palette: dominantColors(copy) }
      colorCache.current.set(src, colors)
      if (photoRefs.current[settledRef.current]?.src === src) showColors(colors)
    }
    const from = thumbSrc ?? src
    copy.src = cors ? `${from}${from.includes('?') ? '&' : '?'}cores` : from
  }
  // ---------- Carrossel em profundidade ----------
  // Inspirado no Depth Carousel do React Bits: as fotos ficam em fila, uma atrás
  // da outra. A da frente fica no centro; a próxima espera atrás e à direita,
  // menor, mais escura e levemente girada. Ao passar, a da frente sai para a
  // esquerda se apagando e a de trás vem para a frente. Dá a volta (3 → 1).
  // Tudo é calculado a partir de uma posição contínua `pos` (0, 1, 2… e frações
  // durante o arraste), então dedo, setas, miniaturas e troca automática usam o
  // mesmo movimento.
  const stageRef = useRef<HTMLDivElement>(null)
  const slideRefs = useRef<(HTMLDivElement | null)[]>([])
  const tintRefs = useRef<(HTMLSpanElement | null)[]>([])
  const grayRefs = useRef<(HTMLSpanElement | null)[]>([])
  const [settled, setSettled] = useState(index)
  // ---------- Layout da fila (React Bits) ----------
  const [layoutName, setLayoutName] = useState<LayoutId>(readLayout)
  // cópias em preto e branco da Sanfona: na página até as fotos saírem dela
  const [grayOn, setGrayOn] = useState(layoutName === 'sanfona')
  const [autoTime, setAutoTime] = useState(readAutoTime) // segundos; 0 = manual
  const autoMsRef = useRef(autoTime * 1000)
  const autoMs = () => autoMsRef.current
  const layoutRef = useRef(layoutName)
  useEffect(() => {
    settledRef.current = settled
  }, [settled])
  const indexRef = useRef(index)
  // indexRef acompanha o índice que o próprio carrossel escolheu; ver o efeito
  // "mudou de fora" mais abaixo.

  const pos = useRef(index)
  // Movimento da fila: uma mola puxa `pos` até `target`. Guarda a velocidade:
  // clicar de novo no meio, ou soltar o arraste, continua o movimento que já
  // existia em vez de começar outro do zero.
  const motion = useRef({
    raf: 0,
    last: 0, // hora do quadro anterior
    v: 0, // velocidade (fotos por segundo)
    morph: 1, // troca de layout: 0 = no antigo, 1 = no novo
    from: [] as Place[], // onde cada foto estava ao trocar de layout
  })

  /** Distância (com volta) da foto i até a posição atual: 0 = na frente. */
  const offsetOf = (i: number, p: number) => {
    let d = i - p
    d = ((d % total) + total) % total
    if (d > total / 2) d -= total
    return d
  }

  // Largura de cada foto, medida só quando muda (tela ou foto carregada): ler
  // a largura dentro do laço, depois de mexer no estilo, forçava o navegador a
  // recalcular a página a cada foto, a cada quadro.
  const widths = useRef<number[]>([])
  const heights = useRef<number[]>([])
  const measure = () => {
    widths.current = slideRefs.current.map((el) => el?.offsetWidth || 300)
    heights.current = slideRefs.current.map((el) => el?.offsetHeight || 400)
  }
  // ---------- Fita do layout Flex ----------
  // Desenhada num canvas atrás da foto da frente. `on`: a fita está na tela no
  // lugar das fotos da página; `strength`: 0 = reta, 1 = torcida.
  const ribbonCanvas = useRef<HTMLCanvasElement | null>(null)
  const ribbon = useRef<FlexRibbon | null>(null)
  const flex = useRef({ on: false, strength: 0 })
  const RIBBON_PAD = 0.24 // folga em cima e embaixo (× altura da foto) para torcer
  const ribbonKey = (i: number) => photos[i].id
  const loadRibbon = () => {
    const r = ribbon.current
    if (!r) return
    const near = [0, 1, -1, 2, -2, 3, -3, 4, -4].map((k) => focusOf(pos.current + k))
    r.trim(new Set(near.map(ribbonKey)))
    for (const i of new Set(near)) {
      const p = photos[i]
      if (r.has(ribbonKey(i))) continue
      // de outro endereço (prévia de testes): cópia que a WebGL pode ler
      const src = corsFor(p.src) ? `${p.src}${p.src.includes('?') ? '&' : '?'}cores` : p.src
      void r.load(ribbonKey(i), src, { w: p.width, h: p.height }).then(() => {
        // chegou a foto: entra na fita (ou liga a fita, se ela esperava por isso)
        if (layoutRef.current !== 'flex' || motion.current.raf) return
        if (flex.current.on) layout(pos.current)
        else startMotion()
      })
    }
  }
  const openRibbon = () => {
    if (ribbon.current && !ribbon.current.lost) return ribbon.current
    const canvas = ribbonCanvas.current
    ribbon.current = canvas && FlexRibbon.create(canvas)
    sizeRibbon()
    return ribbon.current
  }
  const sizeRibbon = () => {
    const stage = stageRef.current
    const canvas = ribbonCanvas.current
    if (!ribbon.current || !stage || !canvas) return
    const pad = Math.round(stage.offsetHeight * RIBBON_PAD)
    canvas.style.top = `${-pad}px`
    canvas.style.height = `${stage.offsetHeight + pad * 2}px`
    ribbon.current.resize(stage.offsetWidth, stage.offsetHeight + pad * 2)
  }
  /** A fita pode aparecer: a foto da frente e as vizinhas já estão na placa. */
  const ribbonReady = () => {
    const r = ribbon.current
    return !!r && !r.lost && [0, 1, -1].every((k) => r.has(ribbonKey(focusOf(pos.current + k))))
  }

  // Último valor gravado em cada foto: só grava o que mudou.
  const written = useRef<Record<string, string>[]>([])
  const places = useRef<Place[]>([])
  const layout = (p: number) => {
    if (!stageRef.current) return
    if (widths.current.length !== total) measure()
    const mode = layoutRef.current
    const m = motion.current
    const mixing = m.morph < 1
    const blend = m.morph ** 3 * (m.morph * (m.morph * 6 - 15) + 10)
    const front = Math.round(p)
    const taped = flex.current.on
    // parada, a foto da frente é a da página; andando, todas são da fita
    const resting = !m.raf && !drag.current?.on
    const cards: RibbonCard[] = []
    // na velocidade as fotos da fita encolhem um pouco e soltam ao parar
    const squeeze = 1 - 0.14 * Math.min(1, Math.abs(m.v) / 4.5)
    for (let i = 0; i < total; i++) {
      const el = slideRefs.current[i]
      if (!el) continue
      const d = offsetOf(i, p)
      const w = widths.current[i] || 300
      const h = heights.current[i] || 400
      let g = placeOf(mode, d, w, h, i)
      g.opacity *= wrapFade(d, total)
      if (mixing && m.from[i]) g = mixPlace(m.from[i], g, blend)
      places.current[i] = g
      // Foto invisível (longe na fila) sai da tela: o navegador não precisa
      // desenhar nem compor as 13 fotos a cada quadro.
      const hidden = g.opacity < 0.004
      // Ordem das camadas só com números inteiros, que mudam uma vez por foto
      // (trocando de layout, a da frente fica por cima até tudo se acomodar).
      const k = Math.round(d + p - front)
      const order = mixing ? 'perto' : ORDER[mode]
      const z = order === 'perto' ? 100 - Math.abs(k) : order === 'chegando' ? 100 + k : 100 - k
      const last = (written.current[i] ??= {})
      const put = (prop: string, value: string, style = el.style) => {
        if (last[prop] === value) return
        last[prop] = value
        style.setProperty(prop.replace(/^(tint|gray)-/, ''), value)
      }
      const inRibbon = taped && !(resting && k === 0)
      if (inRibbon && !hidden)
        cards.push({ key: ribbonKey(i), x: g.tx, w: w * squeeze, h: h * squeeze, alpha: g.opacity })
      put('visibility', hidden ? 'hidden' : 'visible')
      put('pointer-events', g.opacity < 0.05 ? 'none' : 'auto')
      // as vizinhas ficam prontas na placa de vídeo mesmo escondidas: preparar
      // na hora de aparecer dava um engasgo no começo do movimento
      put('will-change', Math.abs(d) > 5 ? 'auto' : 'transform, opacity')
      put('z-index', String(z))
      if (hidden) continue
      put(
        'transform',
        `translate(-50%, -50%) perspective(1400px) translate3d(${g.tx.toFixed(2)}px, ${g.ty.toFixed(2)}px, ${g.tz.toFixed(2)}px) rotateY(${g.ry.toFixed(3)}deg) rotate(${g.rz.toFixed(3)}deg) skewY(${g.skew.toFixed(3)}deg) scale(${g.s.toFixed(4)})`,
      )
      // na fita, a foto da página fica transparente (mas ainda recebe o toque)
      put('opacity', inRibbon ? '0' : g.opacity.toFixed(3))
      put(
        'clip-path',
        g.cutL + g.cutR > 0.2
          ? `inset(0 ${g.cutR.toFixed(1)}px 0 ${g.cutL.toFixed(1)}px round 12px)`
          : 'none',
      )
      const gray = grayRefs.current[i]
      if (gray) put('gray-opacity', g.gray.toFixed(3), gray.style)
      const tint = tintRefs.current[i]
      if (tint) put('tint-opacity', g.tint.toFixed(3), tint.style)
    }
    if (taped) {
      const w = widths.current[focusOf(p)] || 300
      const h = heights.current[focusOf(p)] || 400
      const stageW = stageRef.current.offsetWidth
      const s = flex.current.strength
      ribbon.current?.draw(
        cards,
        s * s * (3 - 2 * s),
        h * RIBBON_PAD * 0.95,
        w / 2 + 4,
        Math.max(stageW, w * 2.2),
      )
    }
    const canvas = ribbonCanvas.current
    if (canvas) canvas.style.visibility = taped ? 'visible' : 'hidden'
  }

  const focusOf = (p: number) => ((Math.round(p) % total) + total) % total

  const notify = (i: number) => {
    if (i !== indexRef.current) {
      indexRef.current = i
      onSelect(i)
    }
  }

  // Para onde a mola está puxando (clicar/girar de novo no meio dela passa mais
  // uma foto, em vez de repetir a mesma); null = fila parada ou no dedo.
  const tweenTarget = useRef<number | null>(null)
  const SPRING = 11 // força da mola (1/s): ~0,8 s por foto, sem passar do ponto
  const MORPH_S = 0.7 // duração da troca de layout
  const animate = (now: number) => {
    const m = motion.current
    // Quadro atrasado não vira salto: a fila anda no máximo 1/30 s por quadro.
    const dt = m.last ? Math.min(1 / 30, Math.max(0, (now - m.last) / 1000)) : 1 / 60
    const frameTime = m.last ? (now - m.last) / 1000 : 0
    m.last = now
    const target = tweenTarget.current
    if (target !== null) {
      // mola criticamente amortecida, na conta exata (igual em 60, 120 Hz…)
      const x = pos.current - target
      const c = m.v + SPRING * x
      const e = Math.exp(-SPRING * dt)
      const nx = (x + c * dt) * e
      m.v = (m.v - SPRING * c * dt) * e
      pos.current = target + nx
      if (Math.abs(nx) < 0.0008 && Math.abs(m.v) < 0.02) {
        tweenTarget.current = null
        m.v = 0
        pos.current = ((target % total) + total) % total
      }
    }
    // Flex: a fita desentorta antes de sair e entorta depois que as fotos chegam.
    const f = flex.current
    if (f.on && m.last) ribbon.current?.pace(frameTime)
    const bending = layoutRef.current === 'flex' && m.morph >= 1 && (f.on || ribbonReady())
    if (bending) {
      f.on = true
      f.strength = Math.min(1, f.strength + dt / 0.7)
    } else if (f.on) {
      f.strength -= dt / 0.28
      if (f.strength <= 0) Object.assign(f, { on: false, strength: 0 })
    }
    const unbending = f.on && !bending
    if (m.morph < 1 && !unbending) m.morph = Math.min(1, m.morph + dt / MORPH_S)
    const moving =
      tweenTarget.current !== null ||
      m.morph < 1 ||
      unbending ||
      (f.on && f.strength < 1) ||
      // acabou de chegar no Flex com as fotos prontas: falta ligar a fita
      (layoutRef.current === 'flex' && !f.on && ribbonReady())
    if (!moving) m.raf = 0
    layout(pos.current)
    if (moving) {
      m.raf = window.requestAnimationFrame(animate)
      return
    }
    if (drag.current?.on) return
    heroRef.current?.classList.remove('is-scrolling')
    const i = focusOf(pos.current)
    // voltou para a mesma foto com a contagem já zerada: recomeça a contar
    if (i === settledRef.current && auto.current.remaining <= 0) {
      auto.current.remaining = autoMs()
      syncAuto()
    }
    setSettled(i)
    setGrayOn(layoutRef.current === 'sanfona')
  }
  const animateRef = useRef(animate)
  useEffect(() => {
    animateRef.current = animate
  })
  const startMotion = () => {
    heroRef.current?.classList.add('is-scrolling')
    const m = motion.current
    if (m.raf) return // já está andando: só muda o destino
    m.last = 0
    m.raf = window.requestAnimationFrame((now) => animateRef.current(now))
  }
  const stopMotion = () => {
    window.cancelAnimationFrame(motion.current.raf)
    motion.current.raf = 0
    motion.current.v = 0
    tweenTarget.current = null
  }
  const tweenTo = (target: number) => {
    tweenTarget.current = target
    notify(focusOf(target))
    startMotion()
  }

  /** Vai até a foto i pelo caminho mais curto (dando a volta se for o caso). */
  const goTo = (i: number) => {
    const target = ((i % total) + total) % total
    let delta = target - pos.current
    delta = ((delta % total) + total) % total
    if (delta > total / 2) delta -= total
    if (Math.abs(delta) < 0.001) return
    tweenTo(Math.round(pos.current + delta))
  }
  const base = () => tweenTarget.current ?? Math.round(pos.current)
  const goNext = () => tweenTo(base() + 1)
  const goPrev = () => tweenTo(base() - 1)

  // Escolheu outro layout: as fotos vão andando de um para o outro.
  // fotos dos lados à mostra: clica-se nelas, as setas somem
  const clickable = SIDE_LAYOUTS.has(layoutName)
  const chooseLayout = (id: LayoutId) => {
    if (id === layoutRef.current) return
    // sai de onde as fotos estão agora, mesmo no meio de outra troca
    motion.current.from = places.current.map((g) => ({ ...g }))
    motion.current.morph = 0
    layoutRef.current = id
    setLayoutName(id)
    if (id === 'sanfona') setGrayOn(true)
    saveLayout(id)
    measure()
    if (id === 'flex') {
      openRibbon()
      loadRibbon()
    }
    startMotion()
  }
  // Índice mudou de fora (ex.: clicaram numa foto do muro da abertura): pula
  // direto para ela, sem animação (a abertura ainda cobre a tela).
  useEffect(() => {
    if (indexRef.current === index) return
    indexRef.current = index
    stopMotion()
    motion.current.morph = 1
    if (layoutRef.current === 'flex') loadRibbon()
    heroRef.current?.classList.remove('is-scrolling')
    pos.current = index
    layout(index)
    setSettled(index)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index])

  // Posição inicial e quando a tela muda de tamanho.
  useEffect(() => {
    layout(pos.current)
    const onResize = () => {
      measure()
      sizeRibbon()
      layout(pos.current)
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      stopMotion()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Flex escolhido (ou salva da outra visita): prepara a fita e as fotos perto.
  useEffect(() => {
    if (layoutName !== 'flex' || !loaded) return
    openRibbon()
    loadRibbon()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutName, settled, loaded])
  // No computador, liga a WebGL com a página parada: na hora de abrir o Flex pela
  // primeira vez isso dava um engasgo. No celular, só quando escolher (memória).
  useEffect(() => {
    if (!entered || window.matchMedia('(pointer: coarse)').matches) return
    const warm = () => {
      if (ribbon.current || motion.current.raf) return
      void openRibbon()?.warm()
    }
    const timer = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(warm)
      else warm()
    }, 1500)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entered])
  useEffect(
    () => () => {
      ribbon.current?.destroy()
      ribbon.current = null
    },
    [],
  )

  // Foto parou no centro: luz e paleta passam a seguir as cores dela.
  useEffect(() => {
    readColors(photoRefs.current[settled])
    // Deixa as vizinhas já carregadas e decodificadas antes de virem para a
    // frente (decodificar no meio da passada dava um tranco).
    for (const step of [1, -1, 2, -2, 3, -3]) {
      const img = photoRefs.current[(settled + step + total) % total]
      if (!img) continue
      img.loading = 'eager'
      img.decode?.().catch(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settled])

  // Arrastar (dedo ou mouse): a fila acompanha; ao soltar, segue o embalo e
  // assenta na foto mais próxima.
  const drag = useRef<{
    x: number
    y: number
    start: number
    lastX: number
    lastT: number
    since: number // começo do gesto
    v: number
    on: boolean
  } | null>(null)
  const dragged = useRef(false) // houve arraste: o clique seguinte não é toque
  const stepPx = () =>
    dragStep(
      layoutRef.current,
      widths.current[indexRef.current] || 300,
      heights.current[indexRef.current] || 400,
    )
  const onStagePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    // Só arrasta (ou abre o zoom na pinça) começando em cima de uma foto: a área
    // do carrossel ocupa a largura toda da tela, e arrastar no vazio trocava a foto.
    if (!(event.target as Element).closest('.hero__slide')) {
      drag.current = null
      return
    }
    if (event.pointerType === 'touch') {
      touches.current.add(event.pointerId)
      // dois dedos em cima da foto: pinça → abre o zoom
      if (touches.current.size === 2) {
        drag.current = null
        touches.current.clear()
        openZoomRef.current()
        return
      }
    }
    dragged.current = false
    if (total < 2 || (event.pointerType === 'mouse' && event.button !== 0)) return
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      start: pos.current,
      lastX: event.clientX,
      lastT: performance.now(),
      since: performance.now(),
      v: 0,
      on: false,
    }
  }
  const onStagePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    const dx = event.clientX - d.x
    const dy = event.clientY - d.y
    if (!d.on) {
      const vertical = isVertical(layoutRef.current)
      if (
        vertical
          ? Math.abs(dy) < 6 || Math.abs(dy) < Math.abs(dx)
          : Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy)
      )
        return
      d.on = true
      // o dedo assume de onde a fila estiver (a troca de layout segue andando)
      tweenTarget.current = null
      motion.current.v = 0
      d.start = pos.current
      d.x = event.clientX
      d.y = event.clientY
      d.lastX = vertical ? event.clientY : event.clientX
      event.currentTarget.setPointerCapture(event.pointerId)
      heroRef.current?.classList.add('is-scrolling')
      setAuto({ dragging: true })
    }
    const now = performance.now()
    // no Empilhar o arraste é para cima/baixo (como rolar a página)
    const vertical = isVertical(layoutRef.current)
    const along = vertical ? event.clientY : event.clientX
    const origin = vertical ? d.y : d.x
    // velocidade do dedo, suavizada (um evento só é muito irregular)
    const dt = Math.max(1, now - d.lastT)
    d.v += ((along - d.lastX) / dt - d.v) * (1 - Math.exp(-dt / 40))
    d.lastX = along
    d.lastT = now
    pos.current = d.start - (along - origin) / stepPx()
    layout(pos.current)
    notify(focusOf(pos.current))
  }
  const onStagePointerUp = (event?: ReactPointerEvent<HTMLDivElement>) => {
    if (event) touches.current.delete(event.pointerId)
    const d = drag.current
    drag.current = null
    if (!d?.on) return
    dragged.current = true
    setAuto({ dragging: false })
    // Ao soltar, a mola continua na velocidade do dedo. Passa de foto com um
    // empurrão rápido ou arrastando mais de um quarto do caminho; no máximo uma
    // foto por gesto.
    const now = performance.now()
    const speed = now - d.lastT > 90 ? 0 : -d.v
    const from = Math.round(d.start)
    const moved = pos.current - from
    let target = from
    // gesto curto e rápido conta como empurrão mesmo com poucos eventos do dedo
    const flick = Math.abs(speed) > 0.3 || (now - d.since < 250 && Math.abs(moved) > 0.05)
    if (speed * moved >= 0 && (flick || Math.abs(moved) > 0.25))
      target = from + Math.sign(moved || speed)
    motion.current.v = Math.max(-8, Math.min(8, (speed * 1000) / stepPx()))
    tweenTo(target)
  }

  // ---------- Girar o celular ----------
  // O giro em si é do sistema; o site anima o que vem depois. Assim que a tela
  // muda de em pé para deitada (ou o contrário), o conteúdo some na hora e,
  // quando o navegador termina de refazer a página, a foto entra virando em
  // 3D (como um cartão sendo virado), vinda do lado do giro, e o resto do site
  // aparece em sequência. Se a pessoa girar de novo no meio, recomeça.
  useEffect(() => {
    const hero = heroRef.current
    if (!hero) return
    const isLandscape = () => window.innerWidth > window.innerHeight
    const angleNow = () =>
      screen.orientation?.angle ?? (typeof window.orientation === 'number' ? window.orientation : 0)
    let landscape = isLandscape()
    let angle = angleNow()
    let settleTimer = 0
    let endTimer = 0
    const onResize = () => {
      const now = isLandscape()
      if (now === landscape && !hero.classList.contains('is-turning')) return
      if (now !== landscape) {
        // Girou: esconde tudo já, antes do navegador mostrar o layout novo.
        const nextAngle = angleNow()
        let delta = ((((nextAngle - angle) % 360) + 540) % 360) - 180
        if (!delta) delta = now ? 90 : -90
        angle = nextAngle
        landscape = now
        hero.style.setProperty('--turn', `${delta > 0 ? 1 : -1}`)
        hero.classList.remove('is-rotating')
        hero.classList.add('is-turning')
      }
      // Espera a tela parar de mudar de tamanho e então anima a entrada.
      window.clearTimeout(settleTimer)
      settleTimer = window.setTimeout(() => {
        layout(pos.current)
        hero.classList.remove('is-turning')
        void hero.offsetWidth
        hero.classList.add('is-rotating')
        window.clearTimeout(endTimer)
        endTimer = window.setTimeout(() => hero.classList.remove('is-rotating'), 1700)
      }, 220)
    }
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)
    return () => {
      window.clearTimeout(settleTimer)
      window.clearTimeout(endTimer)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Atalhos ← e → trocam de foto.
  const navRef = useRef({ goNext, goPrev })
  useEffect(() => {
    navRef.current = { goNext, goPrev }
  })
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event)) return
      if (event.key === 'ArrowRight') navRef.current.goNext()
      if (event.key === 'ArrowLeft') navRef.current.goPrev()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Rodinha do mouse (ou dois dedos no trackpad) passa as fotos: uma por
  // "giro". A inércia do trackpad continua mandando eventos depois do gesto;
  // eles são ignorados até haver uma pausa ou passar um tempo.
  useEffect(() => {
    let acc = 0
    let lastEvent = 0
    let lastStep = 0
    let stepped = false // já passou uma foto neste gesto
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return // pinça do trackpad = zoom do navegador
      const target = event.target as Element | null
      // a lista de músicas e o zoom da foto têm a própria rolagem
      if (target?.closest('.music-player, .photo-zoom')) return
      event.preventDefault()
      const now = performance.now()
      const gap = now - lastEvent
      lastEvent = now
      if (gap > 160) {
        acc = 0
        stepped = false
      }
      const unit = event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? 800 : 1
      const delta =
        (Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY) * unit
      // Depois de passar uma foto, o trackpad (deltas pequenos e contínuos) só
      // passa outra depois de uma pausa no gesto; a rodinha (cliques grandes)
      // pode passar outra a cada 400 ms girando sem parar.
      const notch = Math.abs(delta) >= 50
      if (stepped && !(notch && now - lastStep > 400)) return
      acc += delta
      if (Math.abs(acc) < 40) return
      if (acc > 0) navRef.current.goNext()
      else navRef.current.goPrev()
      acc = 0
      lastStep = now
      stepped = true
    }
    window.addEventListener('wheel', onWheel, { passive: false })
    return () => window.removeEventListener('wheel', onWheel)
  }, [])

  // ---------- Passagem automática ----------
  // De tempos em tempos (a pessoa escolhe) vai para a próxima foto; cliques e teclas em outros lugares não
  // mexem na contagem. Ela só pausa com o mouse em cima da foto ou depois de
  // tocar/clicar nela (outro toque volta a contar), e recomeça a cada foto
  // nova. Com a aba escondida ou no "Manual", não passa.
  // Tudo por referência (sem estado do React): pausar/retomar não redesenha o
  // componente inteiro — antes, passar o mouse na foto dava uma travada — e o
  // anel (na seta e no botão do tempo) é pausado direto no elemento, sem pular.
  const [pageVisible, setPageVisible] = useState(() => !document.hidden)
  const autoOn = started && pageVisible && total > 1 && autoTime > 0
  useEffect(() => {
    const onVisibility = () => setPageVisible(!document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])
  // anéis da contagem na tela e a animação de cada um
  const rings = useRef(new Map<SVGCircleElement, Animation>())
  const auto = useRef({
    on: false, // passagem automática ligada
    hover: false, // mouse em cima da foto
    pinned: false, // tocou/clicou na foto
    dragging: false, // arrastando a foto
    zoom: false, // foto ampliada (zoom aberto)
    remaining: autoTime * 1000, // quanto falta (ms)
    startedAt: 0, // quando a contagem atual começou a correr
    timer: 0,
  })
  const autoRunning = () => {
    const a = auto.current
    return a.on && !a.hover && !a.pinned && !a.dragging && !a.zoom
  }
  /** Para ou volta a contar conforme o estado atual (chamar depois de mudar algo). */
  const syncAuto = () => {
    const a = auto.current
    if (a.timer) {
      window.clearTimeout(a.timer)
      a.timer = 0
      a.remaining = Math.max(0, a.remaining - (performance.now() - a.startedAt))
    }
    // Contagem zerada = a troca já foi pedida e a foto está passando. Só volta a
    // contar quando a foto nova assentar (o efeito de `settled` enche de novo).
    // Antes, qualquer coisa que chamasse syncAuto no meio da troca (voltar para a
    // aba, tocar na foto, o mouse sair dela) agendava outra troca na hora, e o
    // site pulava duas fotos de uma vez.
    if (autoRunning() && a.remaining > 0) {
      a.startedAt = performance.now()
      a.timer = window.setTimeout(() => {
        a.timer = 0
        a.remaining = 0
        // alguém já está trocando de foto (seta, arrasto, rodinha): não soma outra
        if (tweenTarget.current === null) navRef.current.goNext()
        else {
          a.remaining = autoMs()
          syncAuto()
        }
      }, a.remaining)
    }
    // anéis: animação controlada à mão, sempre na posição da contagem
    for (const anim of rings.current.values()) {
      anim.currentTime = autoMs() - a.remaining
      if (autoRunning()) anim.play()
      else anim.pause()
    }
  }
  const setAuto = (patch: Partial<typeof auto.current>) => {
    const a = auto.current
    const changed = Object.entries(patch).some(([k, v]) => a[k as keyof typeof a] !== v)
    if (!changed) return
    Object.assign(a, patch)
    syncAuto()
  }
  // Escolheu outro tempo: a contagem recomeça do zero com ele.
  const chooseTime = (seconds: number) => {
    setAutoTime(seconds)
    saveAutoTime(seconds)
    autoMsRef.current = seconds * 1000
    const a = auto.current
    window.clearTimeout(a.timer)
    a.timer = 0
    Object.assign(a, { remaining: seconds * 1000, pinned: false, on: autoOn && seconds > 0 })
    syncAuto()
  }

  // foto nova: contagem cheia, sem pausa de clique, anel do zero
  useEffect(() => {
    const a = auto.current
    // Desliga a contagem antiga antes de encher: senão o syncAuto descontava da
    // contagem nova o tempo que já tinha passado na antiga (clicar na seta aos
    // 8 s fazia a próxima troca vir 2 s depois, em vez de 10 s).
    window.clearTimeout(a.timer)
    a.timer = 0
    Object.assign(a, { remaining: autoMs(), pinned: false, hover: false })
    syncAuto()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settled])
  // com o zoom aberto, a passagem automática fica parada
  useEffect(() => {
    setAuto({ zoom: zoomOpen })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomOpen])
  useEffect(() => {
    setAuto({ on: autoOn })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOn])
  useEffect(() => () => window.clearTimeout(auto.current.timer), [])
  // anel (re)aparece já na posição certa da contagem
  const syncRef = useRef(syncAuto)
  useEffect(() => {
    syncRef.current = syncAuto
  })
  const setRing = useCallback((el: SVGCircleElement | null) => {
    if (!el) return
    const all = rings.current
    const ms = autoMsRef.current
    const anim = el.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
      duration: ms,
      fill: 'forwards',
      // anda em degraus (~12 por segundo): cada passo redesenha a página, e a 60
      // por segundo isso pesava no celular; num anel fino não se nota
      easing: `steps(${Math.round(ms / 80)})`,
    })
    anim.pause()
    all.set(el, anim)
    syncRef.current()
    return () => {
      anim.cancel()
      all.delete(el)
    }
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
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event)) return
      const key = event.key.toLowerCase()
      if (key === 'l') likeRef.current()
      if (key === 'f') nextFilm()
      if (key === 'z') openZoomRef.current()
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

  // Tudo que se mexe na tela, num só laço por quadro (inspirado no Holo Card do
  // React Bits): a foto é um cartão físico, com molas de verdade.
  // - Inclinação: segue o mouse/dedo sobre a foto, devagar e sem quicar (mola
  //   bem amortecida); sem ninguém tocando, balança sozinha, quase imperceptível.
  // - Luz: a borda acende do lado da luz (a foto em si fica sem filtro nenhum).
  // - Levanta um pouco (escala) quando o mouse/dedo está em cima, com a sombra
  //   embaixo se afastando.
  // - Halo: respira com o grave da música.
  // Para poupar bateria: 30 quadros por segundo no celular, só transform/opacity,
  // e nada se mexe enquanto as fotos estão passando no carrossel.
  const wakeRef = useRef<() => void>(() => {})
  // A luz da moldura acende forte junto com a abertura.
  useEffect(() => {
    if (!started) return
    boost.current = 1
    wakeRef.current()
  }, [started])
  const musicOnRef = useRef(musicOn)
  useEffect(() => {
    musicOnRef.current = musicOn
    wakeRef.current()
  }, [musicOn])

  useEffect(() => {
    const heroEl = heroRef.current
    const backdropEl = heroEl?.querySelector<HTMLElement>('.hero__backdrop')
    if (!heroEl || !backdropEl) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const coarse = window.matchMedia('(pointer: coarse)').matches
    const TILT_MAX = 4 // graus (bem sutil)

    let frame = 0
    let running = false
    let last = performance.now()
    let glow = 0
    let accent = 0
    let clock = Math.random() * 40
    // Estado com velocidade (molas)
    const st = {
      rx: 0,
      vrx: 0,
      ry: 0,
      vry: 0,
      lx: 0.36,
      vlx: 0,
      ly: 0.26,
      vly: 0,
      lift: 1,
      vlift: 0,
    }
    const par = { x: 0, y: 0 } // profundidade do fundo (só mouse)
    // Ponteiro sobre a foto (0–1), ou null se não há ninguém em cima dela.
    let over: { x: number; y: number } | null = null
    let screen: { x: number; y: number } | null = null
    const clamp1 = (v: number) => Math.max(-1, Math.min(1, v))

    const locate = (event: PointerEvent) => {
      const frameEl = frameRef.current
      if (!frameEl) return null
      const f = frameEl.getBoundingClientRect()
      const x = (event.clientX - f.left) / f.width
      const y = (event.clientY - f.top) / f.height
      return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null
    }
    let moved = -1e4 // quando o ponteiro mexeu pela última vez
    const onMove = (event: PointerEvent) => {
      moved = performance.now()
      if (event.pointerType === 'mouse') {
        over = locate(event)
        screen = {
          x: clamp1((event.clientX - innerWidth / 2) / (innerWidth / 2)),
          y: clamp1((event.clientY - innerHeight / 2) / (innerHeight / 2)),
        }
      } else if (event.buttons) {
        // Dedo pressionado em cima da foto: o cartão segue o dedo.
        over = locate(event)
      }
      wake()
    }
    const onDown = (event: PointerEvent) => {
      over = locate(event)
      wake()
    }
    const onUp = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') over = null
      wake()
    }
    const onLeave = () => {
      over = null
      screen = null
    }

    // Mola: aceleração proporcional à distância do alvo, freada pela velocidade.
    const spring = (v: number, vel: number, target: number, k: number, d: number, dt: number) => {
      const next = vel + ((target - v) * k - vel * d) * dt
      return [v + next * dt, next]
    }
    const ease = (value: number, target: number, tau: number, dt: number) =>
      value + (target - value) * (1 - Math.exp(-dt / tau))

    // Último valor gravado em cada estilo: só grava de novo se mudou.
    const written = new WeakMap<CSSStyleDeclaration, Map<string, string>>()
    const put = (style: CSSStyleDeclaration, prop: string, value: string) => {
      let last = written.get(style)
      if (!last) written.set(style, (last = new Map()))
      if (last.get(prop) === value) return
      last.set(prop, value)
      style.setProperty(prop, value)
    }
    let shadowEl: HTMLElement | null = null
    let lastFrame: HTMLElement | null = null
    const lightStep = coarse ? 3 : 1
    const tiltSteps = coarse ? 20 : 50

    const loop = (now: number) => {
      if (!(now - moved < 900 ? livelyFrame : decorFrame)(now)) {
        frame = window.requestAnimationFrame(loop)
        return
      }
      const dt = Math.min(1 / 20, Math.max(1 / 240, (now - last) / 1000))
      last = now

      // Halo com a música
      const { energy, beat } = getMusicPulse()
      accent = Math.max(accent * Math.exp(-dt / 0.35), beat > 0.35 ? beat : 0)
      boost.current *= Math.exp(-dt / 0.5)
      // (mais forte que antes: as reações quase não apareciam)
      const target = Math.min(1, energy * energy * 0.4 + accent * 0.65 + boost.current)
      glow = ease(glow, target, target > glow ? 0.12 : 0.9, dt)

      // Alvos do cartão
      let tx = 0
      let ty = 0
      let lx = 0.36
      let ly = 0.26
      let lift = 1
      const scrolling = heroEl.classList.contains('is-scrolling')
      const frameEl = frameRef.current
      if (frameEl !== lastFrame) {
        // Foto nova na frente: a inclinação começa do zero nela (antes herdava a
        // da anterior e dava um pulinho ao parar) e a antiga fica reta.
        if (lastFrame) put(lastFrame.style, 'transform', 'none')
        lastFrame = frameEl
        st.rx = st.vrx = st.ry = st.vry = st.vlift = 0
        st.lift = 1
      }
      // passando de foto, o cartão vai endireitando (tx, ty, lift já em repouso)
      // (no Flex ela não inclina: a fita continua exatamente de onde a foto está)
      if (scrolling || layoutRef.current === 'flex') lift = 1
      else if (!reduceMotion && over) {
        tx = (0.5 - over.y) * 2 * TILT_MAX
        ty = (over.x - 0.5) * 2 * TILT_MAX
        lx = over.x
        ly = over.y
        lift = 1.01
      } else if (!reduceMotion) {
        clock += dt
        // balanço quase imperceptível, bem lento
        tx = Math.sin(clock * 0.35) * TILT_MAX * 0.2
        ty = Math.sin(clock * 0.27 + 1.2) * TILT_MAX * 0.28
        lx = 0.5 + Math.sin(clock * 0.2) * 0.42
        ly = 0.38 + Math.sin(clock * 0.16 + 0.6) * 0.3
      }
      const steps = Math.ceil(dt / (1 / 240))
      const h = dt / steps
      for (let i = 0; i < steps; i++) {
        ;[st.rx, st.vrx] = spring(st.rx, st.vrx, tx, 40, 13, h)
        ;[st.ry, st.vry] = spring(st.ry, st.vry, ty, 40, 13, h)
        ;[st.lx, st.vlx] = spring(st.lx, st.vlx, lx, 220, 30, h)
        ;[st.ly, st.vly] = spring(st.ly, st.vly, ly, 220, 30, h)
        ;[st.lift, st.vlift] = spring(st.lift, st.vlift, lift, 60, 16, h)
      }
      par.x = ease(par.x, reduceMotion || !screen ? 0 : screen.x, 0.6, dt)
      par.y = ease(par.y, reduceMotion || !screen ? 0 : screen.y, 0.6, dt)

      // Só grava o que mudou (arredondado): cada valor novo obriga o navegador
      // a recalcular a luz. Com as fotos passando, só a inclinação anda.
      if (frameEl) {
        const style = frameEl.style
        put(
          style,
          'transform',
          `perspective(1100px) scale(${st.lift.toFixed(3)}) rotateX(${st.rx.toFixed(2)}deg) rotateY(${st.ry.toFixed(2)}deg)`,
        )
        if (!scrolling) {
          put(style, '--glow', (Math.round(glow * 50) / 50).toFixed(2))
          // no celular a luz anda em passos de 3% (cada passo redesenha a borda)
          put(style, '--lx', `${Math.round((st.lx * 100) / lightStep) * lightStep}%`)
          put(style, '--ly', `${Math.round((st.ly * 100) / lightStep) * lightStep}%`)
          // Quanto mais inclinado, mais a borda acende do lado da luz.
          const tilt = Math.min(1, Math.hypot(st.rx, st.ry) / TILT_MAX)
          put(style, '--tilt', (Math.round(tilt * tiltSteps) / tiltSteps).toFixed(2))
          shadowEl ??= frameEl.querySelector<HTMLElement>('.hero__shadow')
          if (shadowEl?.isConnected)
            put(
              shadowEl.style,
              'transform',
              `translate(${(-st.ry * 0.9).toFixed(1)}px, ${(st.rx * 0.9 + (st.lift - 1) * 260).toFixed(1)}px) scale(${(0.94 + (st.lift - 1) * 1.6).toFixed(3)})`,
            )
          else shadowEl = null
        }
      }
      put(
        backdropEl.style,
        'transform',
        `translate3d(${(par.x * -14).toFixed(1)}px, ${(par.y * -14).toFixed(1)}px, 0) scale(1.12)`,
      )

      // Com "reduzir movimento", dorme quando tudo assentou.
      const settled =
        reduceMotion &&
        !musicOnRef.current &&
        glow < 0.01 &&
        Math.abs(st.vrx) + Math.abs(st.vry) < 0.01
      if (settled) {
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

    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown, { passive: true })
    window.addEventListener('pointerup', onUp, { passive: true })
    window.addEventListener('pointercancel', onUp, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    wake()
    return () => {
      running = false
      wakeRef.current = () => {}
      window.cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      document.documentElement.removeEventListener('pointerleave', onLeave)
    }
  }, [getMusicPulse])

  // Toque na tela (fora dos botões): uma onda de luz sai do ponto tocado e a luz
  // da moldura dá um brilho extra.
  const onHeroPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('button, a')) return
    // No celular, o toque costuma ser para passar as fotos: sem onda de luz por cima.
    if (event.pointerType !== 'mouse') return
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
      setAuto({ pinned: !auto.current.pinned }) // toque duplo é curtida: desfaz a pausa do 1º toque
    } else {
      lastTap.current = { time: now, x, y }
      setAuto({ pinned: !auto.current.pinned }) // um toque na foto pausa (ou volta a contar)
    }
  }

  return (
    <section
      ref={heroRef}
      data-layout={layoutName}
      className={`hero ${loaded && started ? 'is-loaded' : ''} ${entered ? 'is-entered' : ''} ${filmSwap ? 'is-film-swap' : ''} ${clickable ? 'is-clickable' : ''}`}
      style={{ '--film': FILMS[film].filter } as CSSProperties}
      onPointerDown={onHeroPointerDown}
    >
      {/* Fundo: a própria foto, desfocada e escurecida, para a moldura combinar com ela. */}
      <Backdrop photos={photos} index={index} />
      {ripples.map((ripple) => (
        <span
          key={ripple.id}
          className="hero__ripple"
          style={{ left: ripple.x, top: ripple.y }}
          aria-hidden
        />
      ))}

      <header className="hero__header">
        <div className="hero__brand">
          <h1>{title}</h1>
          {online ? (
            <p className="hero__online" aria-live="polite">
              {/* olho em traço fino: "quem está vendo agora" */}
              <svg
                key={`olho-${online}`}
                className="hero__online-icon"
                viewBox="0 0 16 16"
                aria-hidden
              >
                <path d="M1.5 8C3.2 4.9 5.4 3.4 8 3.4S12.8 4.9 14.5 8C12.8 11.1 10.6 12.6 8 12.6S3.2 11.1 1.5 8Z" />
                <circle className="hero__online-pupil" cx="8" cy="8" r="1.9" />
              </svg>
              {/* chave = número: quando muda, o número novo entra subindo */}
              <span className="hero__online-count" key={online}>
                {String(online).padStart(2, '0')}
              </span>
              <span className="hero__online-label">online</span>
            </p>
          ) : null}
        </div>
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

      <figure
        className="hero__figure"
        style={{ '--ar': photos[index].width / photos[index].height } as CSSProperties}
      >
        <div
          ref={stageRef}
          className="hero__carousel"
          onPointerDown={onStagePointerDown}
          onPointerMove={onStagePointerMove}
          onPointerUp={onStagePointerUp}
          onPointerCancel={onStagePointerUp}
        >
          <canvas ref={ribbonCanvas} className="hero__ribbon" aria-hidden />
          {photos.map((p, i) => {
            const active = i === settled
            return (
              <div
                key={p.id}
                ref={(el) => {
                  slideRefs.current[i] = el
                }}
                className={`hero__slide ${active ? 'is-active' : ''}`}
                aria-hidden={i !== index}
                // tocar na foto de trás traz ela para a frente
                onClick={i !== index ? () => !dragged.current && goTo(i) : undefined}
              >
                <div
                  ref={active ? frameRef : undefined}
                  className="hero__frame"
                  onClick={active ? onTap : undefined}
                  // mouse em cima da foto da frente pausa a passagem automática
                  onPointerEnter={
                    active
                      ? (e) => e.pointerType === 'mouse' && setAuto({ hover: true })
                      : undefined
                  }
                  onPointerLeave={active ? () => setAuto({ hover: false }) : undefined}
                >
                  {/* Luz ambiente: a própria foto, bem desfocada, atrás dela — como a
                    luz que uma tela joga na parede. Só na foto parada no centro. */}
                  {active && <span className="hero__shadow" aria-hidden />}
                  {active && (
                    <img
                      className="hero__ambient"
                      src={blurOf(p, 'amb')}
                      alt=""
                      aria-hidden
                      draggable={false}
                    />
                  )}
                  <img
                    ref={(el) => {
                      photoRefs.current[i] = el
                    }}
                    onLoad={(e) => {
                      if (i === settled) readColors(e.currentTarget)
                      measure() // agora a foto tem tamanho: reposiciona a fila
                      layout(pos.current)
                    }}
                    className="hero__photo"
                    src={p.src}
                    alt={p.alt}
                    width={p.width}
                    height={p.height}
                    // a primeira aparece logo; as outras carregam logo em seguida
                    fetchPriority={i === index ? 'high' : 'low'}
                    // as fotos longe da atual só carregam quando chegar perto
                    loading={Math.abs(i - index) <= 2 ? 'eager' : 'lazy'}
                    decoding="async"
                    draggable={false}
                  />
                  {/* Filme antigo sendo varrido (só durante a troca de filme). */}
                  {active && filmSwap && (
                    <span
                      key={filmSwap.id}
                      className={`hero__film-wipe ${filmSwap.dir < 0 ? 'is-back' : ''}`}
                      aria-hidden
                    >
                      <img
                        src={p.src}
                        alt=""
                        style={{ filter: filmSwap.filter }}
                        draggable={false}
                      />
                      <span className="hero__film-streak" />
                    </span>
                  )}
                  {active && (
                    <>
                      <span className="hero__glow" aria-hidden />
                      <span className="hero__edge" aria-hidden />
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
                    </>
                  )}
                </div>
                {/* Sanfona: a mesma foto já em preto e branco, por cima; só a
                    transparência muda (um filtro na foto era refeito a cada quadro). */}
                {grayOn && (
                  <span
                    className="hero__gray"
                    ref={(el) => {
                      grayRefs.current[i] = el
                      if (written.current[i]) delete written.current[i]['gray-opacity']
                    }}
                    aria-hidden
                  >
                    <img src={p.src} alt="" decoding="async" draggable={false} />
                  </span>
                )}
                {/* Escurece as fotos que estão atrás na fila. */}
                <span
                  className="hero__tint"
                  ref={(el) => {
                    tintRefs.current[i] = el
                  }}
                  aria-hidden
                />
              </div>
            )
          })}
        </div>

        {/* Setas discretas dos lados da foto (escondidas nos layouts em que dá
            para clicar na foto do lado). A da direita tem um anel fino que
            vai se fechando até a troca automática. */}
        {total > 1 && (
          <>
            <button
              type="button"
              className="hero__arrow hero__arrow--prev"
              onClick={goPrev}
              aria-label="Foto anterior"
            >
              <svg viewBox="0 0 40 40" aria-hidden>
                <path d="M23 13 L16 20 L23 27" />
              </svg>
            </button>
            <button
              type="button"
              className="hero__arrow hero__arrow--next"
              onClick={goNext}
              aria-label="Próxima foto"
            >
              <svg viewBox="0 0 40 40" aria-hidden>
                <circle className="hero__arrow-track" cx="20" cy="20" r="18.5" />
                {autoOn && !clickable && (
                  <circle
                    key={autoTime}
                    ref={setRing}
                    className="hero__arrow-progress"
                    cx="20"
                    cy="20"
                    r="18.5"
                    pathLength={1}
                  />
                )}
                <path d="M17 13 L24 20 L17 27" />
              </svg>
            </button>
          </>
        )}

        <div className="hero__card">
          <SoundLine getSpectrum={getSpectrum} active={musicOn} />

          <figcaption className="hero__caption">
            <span>{caption}</span>
            <Palette colors={palette} />
            <button
              type="button"
              className="hero__zoom"
              onClick={openZoom}
              aria-label="Ampliar a foto"
              title="Ampliar (Z)"
            >
              <ZoomIcon size={18} />
            </button>
            {/* key = foto: trocou de foto, o coração entra de novo */}
            <PulseHeart
              key={id}
              className="hero__like"
              liked={liked}
              count={likeCount ?? 0}
              showCount={likeCount !== undefined}
              onChange={onLikeButton}
              label={liked ? 'Descurtir foto' : 'Curtir foto'}
              size={18}
              corner={999}
              likedColor="#ff3b5c"
              idleColor="rgb(255 255 255 / 0.85)"
              pillColor="rgb(255 255 255 / 0.06)"
              textColor="rgb(255 255 255 / 0.82)"
            >
              {buttonBursts.map((burst) => (
                <BurstView key={burst.id} burst={burst} />
              ))}
            </PulseHeart>
          </figcaption>
          <div className="hero__meta">
            <PhotoInfo photo={photos[index]} />
            <span className="hero__nav">
              {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
            </span>
          </div>
          <div className="hero__tools">
            <div className="hero__films" role="radiogroup" aria-label="Filme" ref={filmsRef}>
              <span
                className="hero__films-thumb"
                aria-hidden
                style={
                  filmThumb
                    ? { width: filmThumb.w, transform: `translateX(${filmThumb.x}px)` }
                    : { opacity: 0 }
                }
              />
              {FILMS.map((f, i) => (
                <button
                  key={f.id}
                  type="button"
                  role="radio"
                  aria-checked={film === i}
                  className={`hero__film ${film === i ? 'is-active' : ''}`}
                  onClick={() => changeFilm(i)}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="hero__picks">
              <HeroPick
                name="Layout das fotos"
                icon={<LayoutIcon />}
                options={LAYOUTS}
                value={layoutName}
                onChange={chooseLayout}
              />
              {total > 1 && (
                <HeroPick
                  name="Tempo de cada foto"
                  title="Trocar a cada"
                  icon={
                    // relógio: o anel fecha até a próxima foto
                    <svg className="hero__timer" viewBox="0 0 24 24" aria-hidden>
                      <circle className="hero__timer-track" cx="12" cy="12" r="9.5" />
                      {autoOn ? (
                        <circle
                          key={autoTime}
                          ref={setRing}
                          className="hero__timer-progress"
                          cx="12"
                          cy="12"
                          r="9.5"
                          pathLength={1}
                        />
                      ) : (
                        <path d="M9.8 9v6M14.2 9v6" />
                      )}
                    </svg>
                  }
                  options={AUTO_TIMES}
                  value={autoTime}
                  onChange={chooseTime}
                  closeOnPick
                />
              )}
            </div>
          </div>
        </div>
      </figure>
      {zoomOpen && (
        <PhotoZoom
          src={photos[index].src}
          alt={photos[index].alt}
          filter={FILMS[film].filter}
          from={zoom}
          onClose={() => setZoomOpen(false)}
          onPrev={total > 1 ? goPrev : undefined}
          onNext={total > 1 ? goNext : undefined}
          counter={`${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`}
        />
      )}
    </section>
  )
}
