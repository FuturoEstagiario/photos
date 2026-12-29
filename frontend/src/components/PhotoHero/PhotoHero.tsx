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
import {
  EFFECTS,
  LAYOUTS,
  playEffect,
  prepareTexture,
  usesWebGL,
  type EffectId,
  type LayoutId,
} from '../PhotoTransition/transitions'
import { isTyping } from '../../utils/typing'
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

/** "Filmes": jeitos de revelar a foto, só com filtros de cor. */
// ---------- Layouts da fila de fotos ----------
// Cada layout diz onde fica cada foto a partir de `d`: a distância dela até a
// foto da frente (0 = na frente, 1 = a próxima, -1 = a que acabou de sair, e
// frações no meio do movimento). Setas, arraste, rodinha e passagem automática
// só mexem em `d`; o layout decide o resto.
type Place = {
  tx: number
  ty: number
  tz: number
  ry: number
  rz: number
  s: number
  opacity: number
  z: number
  tint: number
}
const DEPTH = 220 // carrossel: px de profundidade por foto
const SPREAD = 0.08 // carrossel: deslocamento para o lado (só uma beiradinha aparece)
const TILT = 6 // carrossel: giro (em profundidade) da foto de trás
const ROLL = 6 // carrossel: inclinação da foto de trás, como numa pilha
const FALLOFF = 0.5 // carrossel: quanto escurece a cada foto para trás
/** Inclinação fixa de cada foto na pilha (sempre a mesma para a mesma foto). */
const tiltOf = (i: number) => (((i * 37) % 11) - 5) * 1.5

function placeOf(
  mode: LayoutId,
  d: number,
  w: number,
  h: number,
  i: number,
  backward: boolean,
): Place {
  const back = Math.max(0, d)
  const near = Math.min(3, back)
  switch (mode) {
    // Empilhar (Scroll Stack): a próxima sobe de baixo e cobre a atual, que
    // encolhe e fica empilhada por trás, um pouco acima.
    case 'empilhar': {
      if (d > 0)
        return {
          tx: 0,
          ty: d * h * 1.06,
          tz: 0,
          ry: 0,
          rz: 0,
          s: 1,
          opacity: d > 1.2 ? 0 : 1,
          z: 100 + d * 10,
          tint: 0,
        }
      return {
        tx: 0,
        ty: d * 26,
        tz: 0,
        ry: 0,
        rz: 0,
        s: Math.max(0.7, 1 + d * 0.06),
        opacity: d < -3.6 ? 0 : 1,
        z: 100 + d * 10,
        tint: Math.min(0.7, -d * 0.26),
      }
    }
    // Pilha (Stack): fotos soltas uma em cima da outra, cada uma meio torta; a
    // de cima é jogada para o lado e a de baixo aparece.
    case 'pilha': {
      if (d >= 0)
        return {
          tx: near * 4,
          ty: near * 10,
          tz: -near * 40,
          ry: 0,
          rz: tiltOf(i) * Math.min(1, d),
          s: 1 - near * 0.03,
          opacity: d > 3.2 ? 0 : 1,
          z: 100 - d * 10,
          tint: Math.min(0.5, d * 0.16),
        }
      return {
        tx: d * w * 1.25,
        ty: d * d * 30,
        tz: 0,
        ry: 0,
        rz: d * 16,
        s: 1,
        opacity: Math.max(0, 1 + d * 1.2),
        z: (backward ? 150 : 120) + d * 10,
        tint: 0,
      }
    }
    // Curva (Circular Gallery): as fotos lado a lado numa faixa curva, que
    // gira para o lado.
    case 'curva': {
      const R = w * 4.5
      const a = (d * w * 1.08) / R
      const far = Math.abs(d)
      return {
        tx: R * Math.sin(a),
        ty: R * (1 - Math.cos(a)),
        tz: 0,
        ry: 0,
        rz: (a * 180) / Math.PI,
        s: 1 - Math.min(3, far) * 0.05,
        opacity: far > 2.6 ? Math.max(0, 1 - (far - 2.6) / 0.4) : 1,
        z: 100 - far * 10,
        tint: Math.min(0.6, far * 0.3),
      }
    }
    // Cartas (Card Swap): as fotos em diagonal, uma atrás da outra; a da frente
    // cai e vai para o fim, e a de trás vem para a frente.
    case 'cartas': {
      if (d >= 0)
        return {
          tx: d * w * 0.16,
          ty: -d * h * 0.1,
          tz: -d * 120,
          ry: -10 * Math.min(1, d),
          rz: 0,
          s: 1,
          opacity: d > 3.3 ? 0 : 1,
          z: 100 - d * 10,
          tint: Math.min(0.6, d * 0.2),
        }
      return {
        tx: 0,
        ty: -d * h * 1.1,
        tz: 0,
        ry: 0,
        rz: d * -4,
        s: 1,
        opacity: Math.max(0, 1 + d * 1.4),
        z: (backward ? 150 : 120) + d * 10,
        tint: 0,
      }
    }
    // Espiral (Infinite Spiral): as fotos sobem numa espiral em volta de um
    // eixo; a da frente fica de frente, as outras viradas para fora.
    case 'espiral': {
      const a = d * ((Math.PI * 2) / 7)
      const R = w * 0.95
      const far = Math.abs(d)
      return {
        tx: R * Math.sin(a),
        ty: d * h * 0.16,
        tz: R * (Math.cos(a) - 1),
        ry: (a * 180) / Math.PI,
        rz: 0,
        s: 1,
        opacity: far > 3 ? 0 : far > 2.4 ? 1 - (far - 2.4) / 0.6 : 1,
        z: Math.round(100 + Math.cos(a) * 40 - far),
        tint: Math.min(0.75, (1 - Math.cos(a)) * 0.4 + far * 0.05),
      }
    }
    // Leque (Bounce Cards): as fotos abertas em leque, como cartas na mão.
    case 'leque': {
      const far = Math.abs(d)
      return {
        tx: d * w * 0.34,
        ty: far * far * h * 0.025 + far * h * 0.02,
        tz: -far * 30,
        ry: 0,
        rz: d * 9,
        s: 1 - Math.min(3, far) * 0.06,
        opacity: far > 3.2 ? 0 : far > 2.6 ? 1 - (far - 2.6) / 0.6 : 1,
        z: 100 - far * 10,
        tint: Math.min(0.6, far * 0.2),
      }
    }
    // Carrossel em profundidade (o de sempre).
    default: {
      const opacity = d < 0 ? Math.max(0, 1 + d * (backward ? 1.15 : 1.7)) : back > 1.5 ? 0 : 1
      return {
        tx: d >= 0 ? SPREAD * w * d : 0.95 * w * d,
        ty: d >= 0 ? -0.02 * w * Math.min(1, d) : 0,
        tz: d >= 0 ? -DEPTH * d : DEPTH * 1.3 * d,
        ry: d >= 0 ? -TILT * Math.min(1, d) : 10 * d,
        rz: d >= 0 ? ROLL * Math.min(1, d) : 7 * d,
        s: 1,
        opacity,
        // quem está chegando fica sempre por cima de quem está saindo
        z: d < 0 ? (backward ? 150 : 50) + d * 10 : 100 - d * 10,
        tint: Math.min(0.85, back * FALLOFF * 1.6),
      }
    }
  }
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

const LAYOUT_KEY = 'photos:layout'
const EFFECT_KEY = 'photos:efeito'
const OLD_KEY = 'photos:transicao' // antes era uma escolha só (layout ou efeito)
const readSaved = <T extends string>(key: string, list: { id: T }[], fallback: T): T => {
  try {
    const saved = localStorage.getItem(key) ?? localStorage.getItem(OLD_KEY)
    if (saved === 'circular') return 'curva' as T // nomes antigos
    if (saved === 'troca') return 'cartas' as T
    return list.some((t) => t.id === saved) ? (saved as T) : fallback
  } catch {
    return fallback
  }
}
const save = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
    localStorage.removeItem(OLD_KEY)
  } catch {
    // navegação privada: vale só nesta visita
  }
}

/**
 * Cópias das fotos que a WebGL pode ler. No site principal as fotos vêm do
 * próprio endereço: serve a própria foto da tela. De outro endereço (prévia de
 * testes), uma cópia pedida com CORS no mesmo endereço da paleta (?cores).
 */
const fxCopies = new Map<string, Promise<HTMLImageElement | null>>()
function fxSource(img: HTMLImageElement | null | undefined, webgl: boolean) {
  if (!img?.complete || !img.naturalWidth) return Promise.resolve(null)
  if (!webgl || !corsFor(img.src)) return Promise.resolve(img)
  const src = img.src
  let copy = fxCopies.get(src)
  if (!copy) {
    copy = new Promise((resolve) => {
      const c = new Image()
      c.crossOrigin = 'anonymous'
      c.onload = () => resolve(c)
      c.onerror = () => resolve(null)
      c.src = `${src}${src.includes('?') ? '&' : '?'}cores`
    })
    fxCopies.set(src, copy)
  }
  return copy
}

/** Dois quadros se cruzando: "transição". */
const TransitionIcon = () => (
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

const AUTO_MS = 10_000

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
  const [settled, setSettled] = useState(index)
  // ---------- Transições (React Bits) ----------
  // layout da fila e efeito da troca, escolhidos separados (combinam)
  const [layoutName, setLayoutName] = useState<LayoutId>(() =>
    readSaved(LAYOUT_KEY, LAYOUTS, 'carrossel'),
  )
  const [effect, setEffect] = useState<EffectId>(() => readSaved(EFFECT_KEY, EFFECTS, 'nenhum'))
  const layoutRef = useRef(layoutName)
  const effectRef = useRef(effect)
  const [fx, setFx] = useState<{
    id: number
    kind: EffectId
    from: number
    to: number
    dir: number
  } | null>(null)
  const fxCount = useRef(0)
  const fxHostRef = useRef<HTMLSpanElement | null>(null)
  useEffect(() => {
    settledRef.current = settled
  }, [settled])
  const indexRef = useRef(index)
  // indexRef acompanha o índice que o próprio carrossel escolheu; ver o efeito
  // "mudou de fora" mais abaixo.

  const pos = useRef(index)
  const tween = useRef(0)

  /** Distância (com volta) da foto i até a posição atual: 0 = na frente. */
  const offsetOf = (i: number, p: number) => {
    let d = i - p
    d = ((d % total) + total) % total
    if (d > total / 2) d -= total
    return d
  }

  // Sentido do movimento: para a frente (próxima) ou para trás (anterior).
  const lastPos = useRef(index)
  const backward = useRef(false)

  // Largura de cada foto, medida só quando muda (tela ou foto carregada): ler
  // a largura dentro do laço, depois de mexer no estilo, forçava o navegador a
  // recalcular a página a cada foto, a cada quadro.
  const widths = useRef<number[]>([])
  const heights = useRef<number[]>([])
  const measure = () => {
    widths.current = slideRefs.current.map((el) => el?.offsetWidth || 300)
    heights.current = slideRefs.current.map((el) => el?.offsetHeight || 400)
  }
  const layout = (p: number) => {
    const stage = stageRef.current
    if (!stage) return
    if (widths.current.length !== total) measure()
    if (Math.abs(p - lastPos.current) > 0.0005) backward.current = p < lastPos.current
    lastPos.current = p
    for (let i = 0; i < total; i++) {
      const el = slideRefs.current[i]
      if (!el) continue
      const d = offsetOf(i, p)
      const w = widths.current[i] || 300
      const h = heights.current[i] || 400
      const g = placeOf(layoutRef.current, d, w, h, i, backward.current)
      el.style.transform = `translate(-50%, -50%) perspective(1400px) translate3d(${g.tx.toFixed(1)}px, ${g.ty.toFixed(1)}px, ${g.tz.toFixed(1)}px) rotateY(${g.ry.toFixed(2)}deg) rotate(${g.rz.toFixed(2)}deg) scale(${g.s.toFixed(4)})`
      const opacity = g.opacity
      el.style.opacity = opacity.toFixed(3)
      el.style.zIndex = String(Math.round(g.z))
      // Foto já apagada (saiu pela frente) não pode receber toques.
      el.style.pointerEvents = opacity < 0.05 ? 'none' : ''
      // Foto invisível (longe na fila) sai da tela de vez: o navegador não
      // precisa desenhar nem compor as 13 fotos a cada quadro.
      const hidden = opacity < 0.005
      el.style.visibility = hidden ? 'hidden' : ''
      el.style.willChange = hidden ? 'auto' : ''
      const tint = tintRefs.current[i]
      if (tint) tint.style.opacity = g.tint.toFixed(3)
    }
  }

  const focusOf = (p: number) => ((Math.round(p) % total) + total) % total

  const notify = (i: number) => {
    if (i !== indexRef.current) {
      indexRef.current = i
      onSelect(i)
    }
  }

  /** Anima a posição até `target` (desacelerando no fim, como "power3.out"). */
  // Para onde a animação atual está indo (clicar/girar de novo no meio dela
  // passa mais uma foto, em vez de repetir a mesma).
  const tweenTarget = useRef<number | null>(null)
  const tweenTo = (target: number, ms = 750) => {
    // Transição escolhida (que não seja o carrossel): a fila pula direto para a
    // foto nova e o efeito é desenhado por cima dela. Só a partir de uma foto
    // parada — no meio de um arraste, o carrossel termina o movimento.
    const kind = effectRef.current
    const still =
      Math.abs(pos.current - Math.round(pos.current)) < 0.001 && tweenTarget.current === null
    if (kind !== 'nenhum' && still && !reducedMotion()) {
      const fromIndex = focusOf(pos.current)
      const toIndex = focusOf(target)
      if (fromIndex === toIndex) return
      window.cancelAnimationFrame(tween.current)
      const dir = Math.sign(target - pos.current) || 1
      notify(toIndex)
      pos.current = toIndex
      layout(pos.current)
      setFx({ id: ++fxCount.current, kind, from: fromIndex, to: toIndex, dir })
      setSettled(toIndex)
      return
    }
    window.cancelAnimationFrame(tween.current)
    tweenTarget.current = target
    heroRef.current?.classList.add('is-scrolling')
    const from = pos.current
    const start = performance.now()
    const ease = (t: number) => 1 - (1 - t) ** 3
    notify(focusOf(target))
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms)
      pos.current = from + (target - from) * ease(t)
      layout(pos.current)
      if (t < 1) {
        tween.current = window.requestAnimationFrame(step)
        return
      }
      tweenTarget.current = null
      pos.current = ((target % total) + total) % total
      layout(pos.current)
      heroRef.current?.classList.remove('is-scrolling')
      setSettled(focusOf(target))
    }
    tween.current = window.requestAnimationFrame(step)
  }

  /** Vai até a foto i pelo caminho mais curto (dando a volta se for o caso). */
  const goTo = (i: number) => {
    const target = ((i % total) + total) % total
    let delta = target - pos.current
    delta = ((delta % total) + total) % total
    if (delta > total / 2) delta -= total
    if (Math.abs(delta) < 0.001) return
    tweenTo(pos.current + delta)
  }
  const base = () => tweenTarget.current ?? Math.round(pos.current)
  const goNext = () => tweenTo(base() + 1)
  const goPrev = () => tweenTo(base() - 1)

  // Escolheu outra transição: guarda e já mostra ela passando para a próxima.
  const [fxPickOpen, setFxPickOpen] = useState(false)
  const layoutLabel = LAYOUTS.find((t) => t.id === layoutName)?.label
  const effectLabel = EFFECTS.find((t) => t.id === effect)?.label
  const fxPickRef = useRef<HTMLDivElement>(null)
  const chooseLayout = (id: LayoutId) => {
    layoutRef.current = id
    setLayoutName(id)
    save(LAYOUT_KEY, id)
    measure()
    layout(pos.current)
  }
  const chooseEffect = (id: EffectId) => {
    effectRef.current = id
    setEffect(id)
    save(EFFECT_KEY, id)
    // já mostra o efeito passando para a próxima foto
    if (id !== 'nenhum' && total > 1) goNext()
  }
  useEffect(() => {
    if (!fxPickOpen) return
    const close = (event: Event) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === 'Escape'
          : !fxPickRef.current?.contains(event.target as Node)
      )
        setFxPickOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [fxPickOpen])

  // Efeitos da WebGL: deixa a foto atual e as vizinhas prontas na placa de
  // vídeo (e, numa prévia de testes, as cópias que a WebGL pode ler) quando o
  // navegador estiver livre — a troca começa sem esperar.
  useEffect(() => {
    if (!usesWebGL(effect) || total < 2) return
    let cancelled = false
    for (const step of [0, 1, -1]) {
      const img = photoRefs.current[(settled + step + total) % total]
      void fxSource(img, true).then((ready) => {
        if (!cancelled && ready) prepareTexture(ready)
      })
    }
    return () => {
      cancelled = true
    }
  }, [settled, effect, total])

  // Toca a transição por cima da foto nova (o canvas nasce dentro dela).
  useLayoutEffect(() => {
    if (!fx) return
    let alive = true
    let cancel = () => {}
    const end = () => {
      if (alive) setFx((current) => (current?.id === fx.id ? null : current))
    }
    const host = fxHostRef.current
    if (!host) {
      end()
      return
    }
    const webgl = usesWebGL(fx.kind)
    const timeout = new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 800))
    void Promise.race([
      Promise.all([
        fxSource(photoRefs.current[fx.from], webgl),
        fxSource(photoRefs.current[fx.to], webgl),
      ]),
      timeout,
    ]).then((pair) => {
      if (!alive) return
      const [from, to] = pair ?? [null, null]
      // foto nova ainda carregando (ou sem permissão): troca sem efeito
      if (!from || !to) return end()
      cancel = playEffect(host, from, to, fx.kind, fx.dir, end)
    })
    return () => {
      alive = false
      cancel()
    }
  }, [fx])

  // Índice mudou de fora (ex.: clicaram numa foto do muro da abertura): pula
  // direto para ela, sem animação (a abertura ainda cobre a tela).
  useEffect(() => {
    if (indexRef.current === index) return
    indexRef.current = index
    window.cancelAnimationFrame(tween.current)
    tweenTarget.current = null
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
      layout(pos.current)
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      window.cancelAnimationFrame(tween.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Foto parou no centro: luz e paleta passam a seguir as cores dela.
  useEffect(() => {
    readColors(photoRefs.current[settled])
    // Deixa as vizinhas já carregadas e decodificadas antes de virem para a
    // frente (decodificar no meio da passada dava um tranco).
    for (const step of [1, -1, 2, -2]) {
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
    v: number
    on: boolean
  } | null>(null)
  const dragged = useRef(false) // houve arraste: o clique seguinte não é toque
  const stepPx = () => {
    const el = slideRefs.current[indexRef.current]
    if (layoutRef.current === 'empilhar') return Math.max(80, (el?.offsetHeight ?? 400) * 0.6)
    return Math.max(60, (el?.offsetWidth ?? 300) * 0.7)
  }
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
      const vertical = layoutRef.current === 'empilhar'
      if (
        vertical
          ? Math.abs(dy) < 6 || Math.abs(dy) < Math.abs(dx)
          : Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy)
      )
        return
      d.on = true
      window.cancelAnimationFrame(tween.current)
      tweenTarget.current = null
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
    const along = layoutRef.current === 'empilhar' ? event.clientY : event.clientX
    const origin = layoutRef.current === 'empilhar' ? d.y : d.x
    d.v = (along - d.lastX) / Math.max(1, now - d.lastT)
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
    // Embalo: projeta para onde a fila iria com a velocidade do dedo.
    const projected = pos.current - (d.v * 180) / stepPx()
    let target = Math.round(projected)
    // no máximo uma foto por gesto
    target = Math.max(Math.round(d.start) - 1, Math.min(Math.round(d.start) + 1, target))
    tweenTo(target, 650)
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
  // A cada 10 s vai para a próxima foto; cliques e teclas em outros lugares não
  // mexem na contagem. Ela só pausa com o mouse em cima da foto ou depois de
  // tocar/clicar nela (outro toque volta a contar), e recomeça a cada foto
  // nova. Com a aba escondida ou "reduzir movimento", não passa.
  // Tudo por referência (sem estado do React): pausar/retomar não redesenha o
  // componente inteiro — antes, passar o mouse na foto dava uma travada — e o
  // anel da seta é pausado direto no elemento, sem pular.
  const [pageVisible, setPageVisible] = useState(() => !document.hidden)
  const autoOn =
    started &&
    pageVisible &&
    total > 1 &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  useEffect(() => {
    const onVisibility = () => setPageVisible(!document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])
  const ringRef = useRef<SVGCircleElement | null>(null)
  const ringAnim = useRef<Animation | null>(null)
  const auto = useRef({
    on: false, // passagem automática ligada
    hover: false, // mouse em cima da foto
    pinned: false, // tocou/clicou na foto
    dragging: false, // arrastando a foto
    zoom: false, // foto ampliada (zoom aberto)
    remaining: AUTO_MS, // quanto falta (ms)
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
    const ring = ringRef.current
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
          a.remaining = AUTO_MS
          syncAuto()
        }
      }, a.remaining)
    }
    if (ring) {
      // anel da seta: animação controlada à mão, sempre na posição da contagem
      if (
        !ringAnim.current ||
        (ringAnim.current.effect as KeyframeEffect | null)?.target !== ring
      ) {
        ringAnim.current?.cancel()
        ringAnim.current = ring.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
          duration: AUTO_MS,
          fill: 'forwards',
          // anda em degraus (~12 por segundo): cada passo redesenha a página, e
          // a 60 por segundo isso pesava no celular; num anel fino não se nota
          easing: `steps(${Math.round(AUTO_MS / 80)})`,
        })
      }
      const anim = ringAnim.current
      anim.currentTime = AUTO_MS - a.remaining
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
  // foto nova: contagem cheia, sem pausa de clique, anel do zero
  useEffect(() => {
    const a = auto.current
    // Desliga a contagem antiga antes de encher: senão o syncAuto descontava da
    // contagem nova o tempo que já tinha passado na antiga (clicar na seta aos
    // 8 s fazia a próxima troca vir 2 s depois, em vez de 10 s).
    window.clearTimeout(a.timer)
    a.timer = 0
    Object.assign(a, { remaining: AUTO_MS, pinned: false, hover: false })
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
    ringRef.current = el
    if (el) syncRef.current()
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
    const minFrameMs = window.matchMedia('(pointer: coarse)').matches ? 32 : 0
    const TILT_MAX = 4 // graus (bem sutil)

    let frame = 0
    let running = false
    let last = performance.now()
    let lastDraw = 0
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
    const onMove = (event: PointerEvent) => {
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
    const lightStep = minFrameMs ? 3 : 1
    const tiltSteps = minFrameMs ? 20 : 50

    const loop = (now: number) => {
      if (minFrameMs && now - lastDraw < minFrameMs) {
        frame = window.requestAnimationFrame(loop)
        return
      }
      lastDraw = now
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
      if (!reduceMotion && over) {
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

      // Enquanto as fotos passam no carrossel, nada se mexe.
      // Só grava o que mudou (arredondado): cada valor novo obriga o navegador
      // a recalcular e redesenhar a borda iluminada, que é cara no celular.
      const frameEl = frameRef.current
      if (frameEl && !heroEl.classList.contains('is-scrolling')) {
        const style = frameEl.style
        put(
          style,
          'transform',
          `perspective(1100px) scale(${st.lift.toFixed(3)}) rotateX(${st.rx.toFixed(2)}deg) rotateY(${st.ry.toFixed(2)}deg)`,
        )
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
      className={`hero ${loaded && started ? 'is-loaded' : ''} ${entered ? 'is-entered' : ''} ${filmSwap ? 'is-film-swap' : ''}`}
      style={{ '--film': FILMS[film].filter } as CSSProperties}
      onPointerDown={onHeroPointerDown}
    >
      {/* Fundo: a própria foto, desfocada e escurecida, para a moldura combinar com ela. */}
      <div className="hero__backdrop" aria-hidden>
        {photos.map((p, i) => (
          <div
            key={p.id}
            className={`hero__backdrop-layer ${i === index ? 'is-active' : ''}`}
            style={{ backgroundImage: `url(${blurOf(p, 'bg')})` }}
          />
        ))}
      </div>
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
              <svg className="hero__online-icon" viewBox="0 0 16 16" aria-hidden>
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
                  {/* Transição escolhida, desenhada por cima da foto nova. Até o
                    efeito começar, a foto antiga fica parada no lugar. */}
                  {active && fx && fx.to === i && (
                    <span key={fx.id} ref={fxHostRef} className="hero__fx" aria-hidden>
                      <img src={photos[fx.from]?.src} alt="" draggable={false} />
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

        {/* Setas discretas dos lados da foto. A da direita tem um anel fino que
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
                {autoOn && (
                  <circle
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
            <div className="hero__fxpick" ref={fxPickRef}>
              <button
                type="button"
                className="hero__fxpick-button"
                aria-haspopup="dialog"
                aria-expanded={fxPickOpen}
                aria-label={`Layout e transição: ${layoutLabel}${effect !== 'nenhum' ? `, ${effectLabel}` : ''}`}
                onClick={() => setFxPickOpen((open) => !open)}
              >
                <TransitionIcon />
                {layoutLabel}
                {effect !== 'nenhum' && <span className="hero__fxpick-plus">· {effectLabel}</span>}
              </button>
              {fxPickOpen && (
                <div className="hero__fxpick-list" role="dialog" aria-label="Layout e transição">
                  <div role="radiogroup" aria-label="Layout">
                    <span className="hero__fxpick-group" aria-hidden>
                      Layout
                    </span>
                    {LAYOUTS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        role="radio"
                        aria-checked={t.id === layoutName}
                        className={t.id === layoutName ? 'is-active' : ''}
                        onClick={() => chooseLayout(t.id)}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <div role="radiogroup" aria-label="Efeito na troca">
                    <span className="hero__fxpick-group" aria-hidden>
                      Efeito
                    </span>
                    {EFFECTS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        role="radio"
                        aria-checked={t.id === effect}
                        className={t.id === effect ? 'is-active' : ''}
                        onClick={() => chooseEffect(t.id)}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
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
