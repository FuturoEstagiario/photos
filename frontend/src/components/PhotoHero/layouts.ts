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

export type LayoutId = 'carrossel' | 'empilhar' | 'pilha' | 'curva' | 'cartas' | 'espiral' | 'leque'

export const LAYOUTS: { id: LayoutId; label: string }[] = [
  { id: 'carrossel', label: 'Carrossel' }, // Depth Carousel
  { id: 'empilhar', label: 'Empilhar' }, // Scroll Stack
  { id: 'pilha', label: 'Pilha' }, // Stack
  { id: 'curva', label: 'Curva' }, // Circular Gallery
  { id: 'cartas', label: 'Cartas' }, // Card Swap
  { id: 'espiral', label: 'Espiral' }, // Infinite Spiral
  { id: 'leque', label: 'Leque' }, // Bounce Cards
]

export type Place = {
  tx: number
  ty: number
  tz: number
  ry: number
  rz: number
  s: number
  opacity: number
  tint: number
}

/**
 * Quem fica por cima de quem. `saindo`: a que sai passa por cima das de trás;
 * `chegando`: a próxima cobre a atual; `perto`: a mais perto da frente.
 */
export type Order = 'saindo' | 'chegando' | 'perto'
export const ORDER: Record<LayoutId, Order> = {
  carrossel: 'saindo',
  empilhar: 'chegando',
  pilha: 'saindo',
  curva: 'perto',
  cartas: 'saindo',
  espiral: 'perto',
  leque: 'perto',
}

/** Quanto o dedo anda (px) para passar uma foto: perto do que a foto anda. */
export const dragStep = (mode: LayoutId, w: number, h: number) =>
  Math.max(
    60,
    {
      carrossel: w * 0.85,
      empilhar: h * 0.85,
      pilha: w,
      curva: w * 1.08,
      cartas: w * 0.7,
      espiral: w * 0.85,
      leque: w * 0.6,
    }[mode],
  )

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
    // encolhe e fica empilhada por trás, um pouco acima.
    case 'empilhar':
      return {
        tx: 0,
        ty: next * h * 1.12 - past * 26,
        tz: 0,
        ry: 0,
        rz: 0,
        s: 1 - Math.min(past, 4) * 0.06,
        // a partir daqui ela já está inteira abaixo da área das fotos
        opacity: d > 0.98 ? 0 : 1 - ramp(2.5, 3.4, past),
        tint: Math.min(0.7, past * 0.26),
      }
    // Pilha (Stack): fotos soltas uma em cima da outra, cada uma meio torta; a
    // de cima é jogada para o lado e a de baixo aparece.
    case 'pilha':
      return {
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
      const R = w * 4.5
      const a = (d * w * 1.08) / R
      return {
        tx: R * Math.sin(a),
        ty: R * (1 - Math.cos(a)),
        tz: 0,
        ry: 0,
        rz: a * DEG,
        s: 1 - far * 0.05,
        opacity: 1 - ramp(2.1, 3, Math.abs(d)),
        tint: Math.min(0.6, far * 0.3),
      }
    }
    // Cartas (Card Swap): as fotos em diagonal, uma atrás da outra; a da frente
    // cai e a de trás vem para a frente.
    case 'cartas':
      return {
        tx: next * w * 0.16 - past * w * 0.06,
        ty: -next * h * 0.1 + past * h * 0.7,
        tz: -next * 120,
        ry: -10 * ramp(0, 1, d),
        rz: past * -7,
        s: 1,
        opacity: (1 - ramp(2.2, 3, d)) * (1 - ramp(0.3, 0.85, -d)),
        tint: Math.min(0.6, next * 0.2),
      }
    // Espiral (Infinite Spiral): as fotos sobem numa espiral em volta de um
    // eixo; a da frente fica de frente, as outras vão virando para o lado.
    case 'espiral': {
      const a = d * ((Math.PI * 2) / 9)
      const R = w * 1.4
      return {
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
  const m = (x: number, y: number) => x + (y - x) * t
  return {
    tx: m(a.tx, b.tx),
    ty: m(a.ty, b.ty),
    tz: m(a.tz, b.tz),
    ry: m(a.ry, b.ry),
    rz: m(a.rz, b.rz),
    s: m(a.s, b.s),
    opacity: m(a.opacity, b.opacity),
    tint: m(a.tint, b.tint),
  }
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
