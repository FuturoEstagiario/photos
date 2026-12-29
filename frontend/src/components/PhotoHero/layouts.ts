// Layouts da fila de fotos, inspirados no React Bits (https://reactbits.dev,
// David Haz, licença MIT + Commons Clause).
//
// Cada layout diz onde fica cada foto a partir de `d`: a distância dela até a
// foto da frente (0 = na frente, 1 = a próxima, -1 = a que acabou de sair, e
// frações no meio do movimento). Setas, arraste, rodinha e passagem automática
// só mexem em `d`; o layout decide o resto.
//
// Para o movimento ser fluido, tudo aqui é função contínua e suave de `d`: nada
// aparece, some ou muda de lugar de repente, em nenhum ponto do caminho nem se
// a pessoa voltar no meio do arraste.

export type LayoutId =
  'carrossel' | 'flex' | 'sanfona' | 'cartas' | 'curva' | 'empilhar' | 'pilha' | 'espiral' | 'leque'

export const LAYOUTS: { id: LayoutId; label: string }[] = [
  { id: 'carrossel', label: 'Carrossel' }, // Depth Carousel
  { id: 'flex', label: 'Flex' }, // Flex Carousel (desenhado em flexRibbon.ts)
  { id: 'sanfona', label: 'Sanfona' }, // Accordion Gallery
  { id: 'cartas', label: 'Cartas' }, // Card Swap
  { id: 'curva', label: 'Curva' }, // Circular Gallery
  { id: 'empilhar', label: 'Empilhar' }, // Scroll Stack
  { id: 'pilha', label: 'Pilha' }, // Stack
  { id: 'espiral', label: 'Espiral' }, // Infinite Spiral
  { id: 'leque', label: 'Leque' }, // Bounce Cards
]

/**
 * Layouts em que as fotos dos dois lados ficam à mostra: clicar nelas troca de
 * foto, então as setas não aparecem (só para quem navega pelo teclado).
 */
export const SIDE_LAYOUTS: ReadonlySet<LayoutId> = new Set([
  'flex',
  'sanfona',
  'curva',
  'espiral',
  'leque',
])

export type Place = {
  tx: number
  ty: number
  tz: number
  ry: number
  rz: number
  skew: number // graus
  s: number
  opacity: number
  tint: number // quanto escurece
  gray: number // quanto perde a cor
  cutL: number // px cortados de cada lado
  cutR: number
}
const FLAT: Place = {
  tx: 0,
  ty: 0,
  tz: 0,
  ry: 0,
  rz: 0,
  skew: 0,
  s: 1,
  opacity: 1,
  tint: 0,
  gray: 0,
  cutL: 0,
  cutR: 0,
}
export const GAP = 12 // espaço entre as fotos no Flex e na Sanfona

/**
 * Quem fica por cima de quem. `saindo`: a que sai passa por cima das de trás;
 * `chegando`: a próxima cobre a atual; `perto`: a mais perto da frente.
 */
export type Order = 'saindo' | 'chegando' | 'perto'
export const ORDER: Record<LayoutId, Order> = {
  carrossel: 'saindo',
  flex: 'perto',
  sanfona: 'perto',
  empilhar: 'chegando',
  pilha: 'saindo',
  curva: 'perto',
  cartas: 'saindo',
  espiral: 'perto',
  leque: 'perto',
}

/** Quanto o dedo anda (px) para passar uma foto: perto do que a foto anda. */
export function dragStep(mode: LayoutId, w: number, h: number) {
  const step: Record<LayoutId, number> = {
    carrossel: w * 0.85,
    flex: w + GAP,
    sanfona: w * 0.6,
    cartas: w * 0.7,
    curva: w * 1.1,
    empilhar: h * 0.85,
    pilha: w,
    espiral: w * 0.85,
    leque: w * 0.6,
  }
  return Math.max(60, step[mode])
}
/** Layouts em que o dedo arrasta para cima/baixo, como quem rola a página. */
export const isVertical = (mode: LayoutId) => mode === 'empilhar'

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
/** 0 antes de `a`, 1 depois de `b`, com começo e fim suaves. */
const ramp = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
/** max(0, x) sem quina no zero (a quina virava um tranco ao passar pela frente). */
const E = 0.1
const soft = (x: number) => (x + Math.sqrt(x * x + E * E) - E) / 2
/** |x| sem quina no zero. */
const softAbs = (x: number) => Math.sqrt(x * x + E * E) - E

/** Inclinação de cada foto na pilha: fixa por foto, uma para cada lado. */
const tiltOf = (i: number) => (i % 2 ? 1 : -1) * (4 + ((i * 5) % 7) * 0.55)

const DEG = 180 / Math.PI

export function placeOf(mode: LayoutId, d: number, w: number, h: number, i: number): Place {
  const next = soft(d) // quanto falta para chegar na frente
  const past = soft(-d) // quanto já saiu da frente
  const far = softAbs(d)
  switch (mode) {
    // Empilhar (Scroll Stack): a próxima sobe de baixo e cobre a atual, que
    // encolhe e escurece por trás, deixando a borda de cima à mostra.
    case 'empilhar': {
      const s = 0.95 - Math.min(past, 4) * 0.045
      return {
        ...FLAT,
        // encolhe a partir do topo: cada uma aparece um pouco acima da outra
        ty: h * 0.025 + next * h * 1.1 - (h / 2) * (0.95 - s) - past * 21,
        s,
        // a partir daqui ela já está inteira abaixo da área das fotos
        opacity: d > 0.98 ? 0 : 1 - ramp(2.4, 3.4, past),
        tint: 0.75 * (1 - 0.72 ** past),
      }
    }
    // Flex (Flex Carousel): fotos encostadas numa fita. Aqui fica só a fita
    // reta; quem torce as pontas é o flexRibbon.
    case 'flex':
      return { ...FLAT, tx: d * (w + GAP), opacity: 1 - ramp(3.6, 4.6, Math.abs(d)) }
    // Sanfona (Accordion Gallery): a da frente aberta, as outras em tiras, sem
    // cor e viradas de leve; uma fecha enquanto a outra abre.
    case 'sanfona': {
      const strip = Math.max(44, w * 0.2)
      const k = Math.ceil(d - 1e-6) // d = k − t, com t de 0 a 1
      const open = ramp(0, 1, k - d) // quanto a próxima já abriu
      const w0 = strip + (w - strip) * (1 - open)
      const w1 = strip + (w - strip) * open
      const left = -w / 2 - open * (strip + GAP) // borda esquerda da que fecha
      const wide = k === 0 ? w0 : k === 1 ? w1 : strip
      const x =
        k <= 0
          ? left + k * (strip + GAP) + wide / 2
          : k === 1
            ? left + w0 + GAP + w1 / 2
            : left + w0 + w1 + 2 * GAP + (k - 2) * (strip + GAP) + strip / 2
      const shut = 1 - (wide - strip) / (w - strip)
      // a foto corre um pouco dentro da tira
      const drift = Math.max(-1.5, Math.min(1.5, -d)) * w * 0.035 * shut
      const cut = (w - wide) / 2
      return {
        ...FLAT,
        tx: x + drift,
        ry: 8 * shut * (k <= 0 ? 1 : -1),
        opacity: 1 - ramp(4.2, 5.4, Math.abs(d)),
        tint: 0.35 * shut,
        gray: shut,
        cutL: Math.max(0, cut - drift),
        cutR: Math.max(0, cut + drift),
      }
    }
    // Pilha (Stack): fotos soltas uma em cima da outra, cada uma meio torta; a
    // de cima é jogada para o lado e a de baixo aparece.
    case 'pilha':
      return {
        ...FLAT,
        tx: next * 5 - past * w * 1.2,
        ty: next * 6 + past * past * 34,
        tz: -next * 18,
        ry: 0,
        rz: tiltOf(i) * ramp(0, 1, d) - past * 15,
        s: 1 - next * 0.015,
        opacity: (1 - ramp(2.2, 3, d)) * (1 - ramp(0.4, 0.95, -d)),
        tint: Math.min(0.5, next * 0.16),
      }
    // Curva (Circular Gallery): as fotos lado a lado numa faixa curva, que
    // gira para o lado.
    case 'curva': {
      const R = w * 5.2
      const a = (d * w * 1.12) / R
      return {
        ...FLAT,
        tx: R * Math.sin(a),
        ty: R * (1 - Math.cos(a)),
        rz: a * DEG,
        opacity: 1 - ramp(2.3, 3.3, Math.abs(d)),
        tint: Math.min(0.2, far * 0.12),
      }
    }
    // Cartas (Card Swap): baralho em diagonal, com as cartas enviesadas; a da
    // frente cai e as de trás avançam um lugar.
    case 'cartas': {
      const q = Math.min(next, 4)
      return {
        ...FLAT,
        tx: q * w * 0.15 - w * 0.02,
        ty: h * 0.045 - q * h * 0.07 + past * h * 1.15,
        tz: -q * 95,
        skew: 5,
        s: 0.88,
        opacity: (1 - ramp(2.6, 3.6, d)) * (1 - ramp(0.4, 0.95, -d)),
        tint: Math.min(0.5, next * 0.13),
      }
    }
    // Espiral (Infinite Spiral): as fotos sobem numa espiral em volta de um
    // eixo; a da frente fica de frente, as outras vão virando para o lado.
    case 'espiral': {
      const a = d * ((Math.PI * 2) / 9)
      const R = w * 1.4
      return {
        ...FLAT,
        tx: R * Math.sin(a),
        ty: d * h * 0.13,
        tz: R * (Math.cos(a) - 1) * 0.8,
        ry: a * DEG,
        rz: 0,
        s: 1,
        opacity: 1 - ramp(1.5, 2.2, Math.abs(d)),
        tint: Math.min(0.75, (1 - Math.cos(a)) * 1.1 + far * 0.12),
      }
    }
    // Leque (Bounce Cards): as fotos abertas em leque, como cartas na mão. No
    // meio da troca as duas se afastam até se desencostarem, e só então uma
    // passa para baixo da outra: ninguém "pula" de camada.
    case 'leque': {
      const side = Math.sin(Math.PI * Math.min(1, Math.abs(d))) ** 2 * Math.sign(d)
      return {
        ...FLAT,
        tx: w * (d * 0.34 + side * 0.4),
        ty: h * (far * far * 0.022 + far * 0.02),
        tz: -far * 30,
        ry: 0,
        rz: d * 9,
        s: 1 - Math.min(3, far) * 0.06,
        opacity: 1 - ramp(2.1, 3, Math.abs(d)),
        tint: Math.min(0.6, far * 0.2),
      }
    }
    // Carrossel em profundidade: a próxima espera atrás, meio de lado; a da
    // frente sai para a esquerda.
    default:
      return {
        ...FLAT,
        tx: w * (next * 0.08 - past * 0.95),
        ty: -0.02 * w * ramp(0, 1, d),
        tz: -220 * next - 180 * past,
        ry: -6 * ramp(0, 1, d) - 10 * past,
        rz: 6 * ramp(0, 1, d) - 7 * past,
        s: 1,
        opacity: (1 - ramp(1.15, 1.9, d)) * (1 - ramp(0.2, 0.75, -d)),
        tint: Math.min(0.85, next * 0.8),
      }
  }
}

/** Meio do caminho entre dois lugares (trocar de layout é um movimento só). */
export function mixPlace(a: Place, b: Place, t: number): Place {
  const out = { ...b }
  for (const k in out) {
    const key = k as keyof Place
    out[key] = a[key] + (b[key] - a[key]) * t
  }
  return out
}

/** Fotos no fim da fila, onde ela dá a volta, somem antes de trocar de lado. */
export const wrapFade = (d: number, total: number) =>
  total < 3 ? 1 : 1 - ramp(total / 2 - 0.45, total / 2 - 0.05, Math.abs(d))

const LAYOUT_KEY = 'photos:layout'
// chaves de versões anteriores (layout e efeito já foram uma escolha só)
const OLD_KEYS = ['photos:transicao', 'photos:efeito']
const OLD_NAMES: Record<string, LayoutId> = { circular: 'curva', troca: 'cartas' }

export function readLayout(): LayoutId {
  try {
    const saved = localStorage.getItem(LAYOUT_KEY) ?? localStorage.getItem(OLD_KEYS[0]) ?? ''
    const id = OLD_NAMES[saved] ?? saved
    return LAYOUTS.find((l) => l.id === id)?.id ?? 'carrossel'
  } catch {
    return 'carrossel'
  }
}

export function saveLayout(id: LayoutId) {
  try {
    localStorage.setItem(LAYOUT_KEY, id)
    for (const key of OLD_KEYS) localStorage.removeItem(key)
  } catch {
    // navegação privada: vale só nesta visita
  }
}
