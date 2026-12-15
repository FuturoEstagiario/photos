import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import type { Track } from '../../services/itunes'
import { APPLE_MUSIC_PLAYLIST_URL } from '../../config/playlist'
import {
  CloseIcon,
  MutedIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PlaylistIcon,
  PrevIcon,
  VolumeIcon,
} from '../Icons/Icons'
import ElasticSlider from '../ElasticSlider/ElasticSlider'
import './MusicPlayer.css'

// ---------- Player personalizável ----------
// A pessoa escolhe a ordem dos botões, quais aparecem e o tamanho do player.
// Fica guardado no navegador para a próxima visita.
type ItemId = 'cover' | 'prev' | 'play' | 'next' | 'volume' | 'list'
/** Ordem, botões ocultos e o tamanho da caixinha (em px; vazio = automático). */
type Layout = {
  order: ItemId[]
  hidden: ItemId[]
  /** Tamanho dos botões: P, M ou G. */
  size: 'p' | 'm' | 'g'
  /** Tamanho da caixinha (px), escolhido arrastando o canto; vazio = automático. */
  w?: number
  h?: number
  /** Tamanho da capa (px), escolhido pela alça dela; vazio = igual aos botões. */
  cover?: number
  /** Botões soltos em qualquer ponto da caixinha: posição relativa (0–1). */
  pos?: Partial<Record<ItemId, [number, number]>>
}
const ALL_ITEMS: ItemId[] = ['cover', 'prev', 'play', 'next', 'volume', 'list']
const DEFAULT_LAYOUT: Layout = { order: ALL_ITEMS, hidden: [], size: 'm' }
const CELLS = { p: 40, m: 50, g: 62 } // tamanho dos botões em cada opção (px)
const LAYOUT_KEY = 'photos:player-layout'
const PAD = 10 // respiro interno da caixinha (px)
const GAP = 3 // espaço entre os botões (px)

function loadLayout(): Layout {
  try {
    const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? 'null') as Partial<Layout> | null
    if (!saved) return DEFAULT_LAYOUT
    // garante que a ordem tem todos os botões, sem repetir (se um botão novo
    // for criado no futuro, ele aparece no fim)
    const order = [
      ...(saved.order ?? []).filter((id) => ALL_ITEMS.includes(id)),
      ...ALL_ITEMS.filter((id) => !(saved.order ?? []).includes(id)),
    ]
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
    return {
      order: [...new Set(order)],
      hidden: (saved.hidden ?? []).filter((id) => ALL_ITEMS.includes(id)),
      size: saved.size && saved.size in CELLS ? saved.size : 'm',
      w: num(saved.w),
      h: num(saved.h),
      cover: num(saved.cover),
      pos: Object.fromEntries(
        Object.entries(saved.pos ?? {}).filter(
          ([id, v]) =>
            ALL_ITEMS.includes(id as ItemId) &&
            Array.isArray(v) &&
            v.length === 2 &&
            v.every((n) => typeof n === 'number' && n >= 0 && n <= 1),
        ),
      ),
    }
  } catch {
    return DEFAULT_LAYOUT
  }
}

/** Capa em boa resolução (a iTunes API aceita outros tamanhos na URL). */
const artwork = (url: string, px: number) =>
  url.replace(
    /\/\d+x\d+bb\./,
    `/${Math.min(600, Math.ceil((px * 2) / 100) * 100)}x${Math.min(600, Math.ceil((px * 2) / 100) * 100)}bb.`,
  )

type Props = {
  tracks: Track[]
  /** Faixa atual */
  index: number | null
  playing: boolean
  muted: boolean
  onToggleMute: () => void
  /** Volume do controle deslizante (0 a 1). */
  volume: number
  onVolume: (value: number) => void
  onSelect: (index: number) => void
  onNext: () => void
  onPrevious: () => void
  onPlayPause: () => void
  /** Onde a música está (para o anel de progresso em volta da capa). */
  getProgress: () => { position: number; duration: number }
}

export function MusicPlayer({
  tracks,
  index,
  playing,
  muted,
  onToggleMute,
  volume,
  onVolume,
  onSelect,
  onNext,
  onPrevious,
  onPlayPause,
  getProgress,
}: Props) {
  const [open, setOpen] = useState(false)

  const [stored, setLayout] = useState<Layout>(loadLayout)
  // No celular fica sempre a versão minimalista (pílula com todos os botões);
  // a personalização é só para telas maiores.
  const compactQuery = '(max-width: 640px), (max-height: 520px) and (orientation: landscape)'
  const [compact, setCompact] = useState(() => window.matchMedia(compactQuery).matches)
  useEffect(() => {
    const mq = window.matchMedia(compactQuery)
    const onChange = () => setCompact(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  // Versão minimalista do celular (a do começo do projeto): avançar, volume
  // e, depois de um separador, a lista de músicas.
  const layout: Layout = compact
    ? { ...DEFAULT_LAYOUT, hidden: ['cover', 'prev', 'play'], size: 'm' }
    : stored
  const saveLayout = (next: Layout) => {
    setLayout(next)
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(next))
    } catch {
      // sem armazenamento: vale só nesta visita
    }
  }
  const [editingRaw, setEditing] = useState(false)
  const editing = editingRaw && !compact
  // Editando, mostra todos (os ocultos aparecem apagados); fora disso, só os visíveis.
  const items = editing ? layout.order : layout.order.filter((id) => !layout.hidden.includes(id))
  const toggleHidden = (id: ItemId) =>
    saveLayout({
      ...layout,
      hidden: layout.hidden.includes(id)
        ? layout.hidden.filter((h) => h !== id)
        : [...layout.hidden, id],
    })

  // Segurar o dedo/mouse no player por meio segundo também entra no modo de edição.
  const barRef = useRef<HTMLDivElement>(null)
  const longPress = useRef(0)
  const onBarPointerDown = () => {
    if (editing || compact) return
    window.clearTimeout(longPress.current)
    longPress.current = window.setTimeout(() => {
      setEditing(true)
      setOpen(false)
    }, 550)
  }
  const cancelLongPress = () => window.clearTimeout(longPress.current)

  // Fecha a edição ao tocar fora do player.
  useEffect(() => {
    if (!editing) return
    const onDown = (event: PointerEvent) => {
      if (!barRef.current?.contains(event.target as Node)) setEditing(false)
    }
    window.addEventListener('pointerdown', onDown)
    return () => window.removeEventListener('pointerdown', onDown)
  }, [editing])

  // Arrastar para trocar de lugar: o botão segue o dedo; os outros abrem espaço.
  const itemsRef = useRef<HTMLDivElement>(null)
  const [dragId, setDragId] = useState<ItemId | null>(null)
  const dragMoved = useRef(false)
  const [dropTarget, setDropTarget] = useState<ItemId | null>(null)
  const onItemPointerDown = (event: ReactPointerEvent<HTMLDivElement>, id: ItemId) => {
    const container = itemsRef.current
    if (!container) return
    const els = [...container.querySelectorAll<HTMLElement>('.music-player__item')]
    const rects = els.map((el) => el.getBoundingClientRect())
    const ids = els.map((el) => el.dataset.id as ItemId)
    const dragged = els[ids.indexOf(id)]
    const box = container.getBoundingClientRect()
    const own = dragged.getBoundingClientRect()
    let endX = event.clientX
    let endY = event.clientY
    const startX = event.clientX
    const startY = event.clientY
    let target: ItemId | null = null
    dragMoved.current = false
    const move = (e: PointerEvent) => {
      const dx = e.clientX - startX
      const dy = e.clientY - startY
      endX = e.clientX
      endY = e.clientY
      if (!dragMoved.current && Math.hypot(dx, dy) < 5) return
      if (!dragMoved.current) {
        dragMoved.current = true
        setDragId(id)
      }
      dragged.style.transform = `translate(${dx}px, ${dy}px) scale(1.08)`
      // o lugar novo é o botão que está embaixo do dedo
      const hit = rects.findIndex(
        (r) =>
          e.clientX >= r.left &&
          e.clientX <= r.right &&
          e.clientY >= r.top &&
          e.clientY <= r.bottom,
      )
      target = hit >= 0 && ids[hit] !== id ? ids[hit] : null
      setDropTarget(target)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      dragged.style.transform = ''
      setDragId(null)
      setDropTarget(null)
      if (dragMoved.current) {
        const pos = { ...layout.pos }
        const inside =
          endX >= box.left && endX <= box.right && endY >= box.top && endY <= box.bottom
        if (target) {
          // largou em cima de outro botão: trocam de lugar
          const order = layout.order.filter((o) => o !== id)
          const at = layout.order.indexOf(target)
          const from = layout.order.indexOf(id)
          order.splice(from < at ? order.indexOf(target) + 1 : order.indexOf(target), 0, id)
          const mine = pos[id]
          const theirs = pos[target]
          delete pos[id]
          delete pos[target]
          if (theirs) pos[id] = theirs
          if (mine) pos[target] = mine
          saveLayout({ ...layout, order, pos })
        } else if (inside) {
          // largou num espaço vazio: o botão fica exatamente ali
          const freeW = Math.max(1, box.width - own.width)
          const freeH = Math.max(1, box.height - own.height)
          const left = Math.min(freeW, Math.max(0, own.left + endX - startX - box.left))
          const top = Math.min(freeH, Math.max(0, own.top + endY - startY - box.top))
          pos[id] = [left / freeW, top / freeH]
          saveLayout({ ...layout, pos })
        } else if (pos[id]) {
          // arrastou para fora da caixinha: volta para a arrumação automática
          delete pos[id]
          saveLayout({ ...layout, pos })
        }
      }
      // o clique que vem logo depois do arraste não deve ocultar o botão
      window.setTimeout(() => (dragMoved.current = false), 0)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  // ---------- Redimensionar a caixinha ----------
  // Arrasta o canto de cima à esquerda (o player fica preso no canto de baixo à
  // direita da tela): para fora cresce, para dentro diminui. Os botões se
  // reorganizam sozinhos para caber.
  // ---------- Tamanhos ----------
  // Três coisas independentes:
  // - os botões têm o tamanho de P / M / G;
  // - a capa tem o tamanho da alça dela (ocupa um quadrado de várias células);
  // - a caixinha tem a largura e a altura arrastadas no canto (livres), e os
  //   botões se distribuem dentro dela. Ela nunca fica menor que o necessário
  //   nem passa por cima da foto.
  const cell = CELLS[layout.size]
  const coverPx = Math.max(cell, layout.cover ?? cell)
  const CUSTOM = compact ? 0 : 14 // espaço do botão ⋮ (não existe no celular)
  const SEP = 8 // espaço entre a capa e os grupos de botões
  const span = (k: number) => k * cell + (k - 1) * GAP

  // Os botões se dividem em dois grupos: os que vêm antes da capa e os que vêm
  // depois (na ordem escolhida). A capa fica entre eles, então arrastá-la para
  // o começo, meio ou fim muda o lado em que ela aparece.
  // Botões soltos (arrastados para um espaço vazio) ficam onde foram largados
  // e saem da arrumação automática; os outros se reorganizam sozinhos.
  const isFree = (id: ItemId) => Boolean(layout.pos?.[id])
  const flowItems = items.filter((id) => !isFree(id))
  const freeItems = items.filter(isFree)
  const hasCover = flowItems.includes('cover')
  const coverIdx = flowItems.indexOf('cover')
  const groupA = hasCover ? flowItems.slice(0, coverIdx) : flowItems
  const groupB = hasCover ? flowItems.slice(coverIdx + 1) : []

  const groupSize = (k: number, c: number) =>
    k === 0 ? { w: 0, h: 0 } : { w: span(c), h: span(Math.ceil(k / c)) }

  // Monta a arrumação para um miolo w×h, lado a lado (row) ou empilhado
  // (column), com a capa de tamanho c: testa todas as combinações de colunas
  // dos dois grupos e fica com a que cabe e melhor ocupa o espaço.
  const plan = (w: number, h: number, dir: 'row' | 'column', c: number) => {
    const nA = groupA.length
    const nB = groupB.length
    const cv = hasCover ? c : 0
    const seps = hasCover ? SEP * ((nA ? 1 : 0) + (nB ? 1 : 0)) : SEP * (nA && nB ? 1 : 0)
    let best = { dir, colsA: nA, colsB: nB, needW: Infinity, needH: Infinity }
    let bestScore = Infinity
    for (let cA = nA ? 1 : 0; cA <= nA; cA++) {
      for (let cB = nB ? 1 : 0; cB <= nB; cB++) {
        const A = groupSize(nA, cA)
        const B = groupSize(nB, cB)
        const needW = dir === 'row' ? A.w + B.w + cv + seps : Math.max(A.w, B.w, cv)
        const needH = dir === 'row' ? Math.max(A.h, B.h, cv) : A.h + B.h + cv + seps
        const over = Math.max(0, needW - w) + Math.max(0, needH - h)
        const shape =
          needW > 0 && needH > 0 ? Math.abs(Math.log((needW / needH) * (h / Math.max(w, 1)))) : 0
        const score = over * 1000 + shape
        if (score < bestScore || !Number.isFinite(best.needW)) {
          bestScore = score
          best = { dir, colsA: cA, colsB: cB, needW, needH }
        }
      }
    }
    return best
  }

  // Espaço livre sem cobrir a foto (à direita dela; no celular, embaixo dela)
  // e deixando lugar para a playlist abrir em cima do player.
  const HEADER = 64
  const PANEL_MIN = 240
  const roomFor = () => {
    const photo = document
      .querySelector('.hero__slide.is-active .hero__photo')
      ?.getBoundingClientRect()
    const card = document.querySelector('.hero__card')?.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const panelRoom = vh - 16 - 12 - HEADER - PANEL_MIN
    const arrow = document.querySelector('.hero__arrow--next')?.getBoundingClientRect()
    const edge = Math.max(photo?.right ?? 0, card?.right ?? 0, arrow?.right ?? 0)
    const right = edge ? vw - edge - 32 : vw - 32
    if (right >= 200) return { w: Math.min(right, 640), h: Math.min(panelRoom, 420) }
    // embaixo de tudo que é da foto: cartão, legenda e filtros
    const bottom = Math.max(
      0,
      ...['.hero__card', '.hero__caption', '.hero__films', '.hero__tools'].map((sel) => {
        const r = document.querySelector(sel)?.getBoundingClientRect()
        return r && r.height > 0 ? r.bottom : 0
      }),
    )
    const below = bottom ? vh - bottom - 20 : vh * 0.3
    return { w: vw - 32, h: Math.min(Math.max(below, PAD * 2 + cell), panelRoom) }
  }
  const room = roomFor()
  const autoPlan = plan(1e5, Math.max(coverPx, cell), 'row', coverPx)
  const autoW = PAD * 2 + CUSTOM + autoPlan.needW + (compact ? 16 : 0)
  const wantW = Math.min(room.w, layout.w ?? autoW)
  const wantH = Math.min(room.h, layout.h ?? PAD * 2 + Math.max(coverPx, cell))
  const fitsIn = (p: ReturnType<typeof plan>, w: number, h: number) =>
    p.needW <= w + 0.5 && p.needH <= h + 0.5
  // Escolhe lado a lado ou empilhado: o que couber; se os dois couberem, o
  // que combina com o formato da caixa.
  const choose = (w: number, h: number, c: number) => {
    const r = plan(w, h, 'row', c)
    const k = plan(w, h, 'column', c)
    if (fitsIn(r, w, h) && fitsIn(k, w, h)) return w >= h ? r : k
    if (fitsIn(r, w, h)) return r
    if (fitsIn(k, w, h)) return k
    return r.needW * r.needH <= k.needW * k.needH ? r : k
  }
  let inW = Math.max(cell, wantW - PAD * 2 - CUSTOM)
  let inH = Math.max(cell, wantH - PAD * 2)
  let arr = choose(inW, inH, coverPx)
  // Não coube na caixinha: ela cresce até o limite da tela...
  if (!fitsIn(arr, inW, inH)) {
    inW = Math.max(inW, Math.min(arr.needW, room.w - PAD * 2 - CUSTOM))
    inH = Math.max(inH, Math.min(arr.needH, room.h - PAD * 2))
    arr = choose(inW, inH, coverPx)
  }
  // Alta demais para o espaço (ex.: celular): fica mais larga em vez de alta.
  const roomInW = room.w - PAD * 2 - CUSTOM
  const roomInH = room.h - PAD * 2
  while (arr.needH > roomInH + 0.5 && inW < roomInW) {
    inW = Math.min(roomInW, inW + 8)
    inH = Math.min(inH, roomInH)
    arr = choose(inW, inH, coverPx)
  }
  // ...e se nem assim couber, a capa diminui até caber.
  let coverShown = coverPx
  while (
    (!fitsIn(arr, inW, inH) || arr.needH > roomInH + 0.5 || arr.needW > roomInW + 0.5) &&
    coverShown > cell
  ) {
    coverShown = Math.max(cell, coverShown - 8)
    arr = choose(inW, inH, coverShown)
  }
  if (layout.pos?.cover) coverShown = Math.min(coverShown, roomInW, roomInH)
  const boxW = Math.round(Math.max(inW, arr.needW) + PAD * 2 + CUSTOM)
  const boxH = Math.round(Math.max(inH, arr.needH) + PAD * 2)
  const minW = PAD * 2 + CUSTOM + cell
  const minH = PAD * 2 + cell
  const maxW = () => roomFor().w
  const maxH = () => roomFor().h

  const [, setViewport] = useState(0)
  useEffect(() => {
    const onResize = () => setViewport((v) => v + 1)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const onResizePointerDown = (event: ReactPointerEvent<HTMLSpanElement>) => {
    event.preventDefault()
    event.stopPropagation()
    const startX = event.clientX
    const startY = event.clientY
    const w0 = boxW
    const h0 = boxH
    const handle = event.currentTarget
    handle.setPointerCapture(event.pointerId)
    let next = { w: w0, h: h0 }
    const move = (e: PointerEvent) => {
      next = {
        w: Math.round(Math.min(maxW(), Math.max(minW, w0 - (e.clientX - startX)))),
        h: Math.round(Math.min(maxH(), Math.max(minH, h0 - (e.clientY - startY)))),
      }
      setLayout((l) => ({ ...l, ...next }))
    }
    const up = () => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', up)
      handle.removeEventListener('pointercancel', up)
      saveLayout({ ...layoutRef.current, ...next })
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', up)
    handle.addEventListener('pointercancel', up)
  }
  // Tamanho da capa, independente: arrastando a alça no canto de cima à direita
  // da capa (para cima/direita cresce, para baixo/esquerda diminui).
  const COVER_MIN = 32
  const COVER_MAX = () => Math.min(240, roomFor().h - PAD * 2, roomFor().w - PAD * 2 - CUSTOM)
  const onCoverResizePointerDown = (event: ReactPointerEvent<HTMLSpanElement>) => {
    event.preventDefault()
    event.stopPropagation()
    const handle = event.currentTarget
    handle.setPointerCapture(event.pointerId)
    // o clique que vem depois de soltar a alça não deve ocultar a capa
    dragMoved.current = true
    const startX = event.clientX
    const startY = event.clientY
    const c0 = coverShown
    let next = c0
    const move = (e: PointerEvent) => {
      const d = Math.max(e.clientX - startX, startY - e.clientY)
      next = Math.round(Math.min(COVER_MAX(), Math.max(COVER_MIN, c0 + d)))
      setLayout((l) => ({ ...l, cover: next }))
    }
    const up = () => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', up)
      handle.removeEventListener('pointercancel', up)
      saveLayout({ ...layoutRef.current, cover: next })
      window.setTimeout(() => (dragMoved.current = false), 0)
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', up)
    handle.addEventListener('pointercancel', up)
  }
  const layoutRef = useRef(layout)
  useEffect(() => {
    layoutRef.current = layout
  })

  const [intro, setIntro] = useState(true)
  useEffect(() => {
    const timer = window.setTimeout(() => setIntro(false), 3600)
    return () => window.clearTimeout(timer)
  }, [])
  const track = index !== null ? tracks[index] : null

  // Anel em volta da capa: quanto da música (prévia de 30 s) já tocou.
  const [progress, setProgress] = useState(0)
  useEffect(() => {
    const tick = () => {
      const { position, duration } = getProgress()
      setProgress(duration ? Math.min(1, position / duration) : 0)
    }
    tick()
    const timer = window.setInterval(tick, 250)
    return () => window.clearInterval(timer)
  }, [getProgress, index])
  const listRef = useRef<HTMLUListElement>(null)

  // Ao abrir a lista, a música que está tocando aparece no meio dela.
  useEffect(() => {
    if (!open) return
    const current = listRef.current?.querySelector<HTMLElement>('.is-current')
    current?.scrollIntoView({ block: 'center' })
  }, [open])

  // Volume: no computador o controle aparece ao passar o mouse; no celular, o
  // primeiro toque no alto-falante abre o controle (o segundo liga/desliga o som)
  // e ele fecha sozinho depois de alguns segundos parado.
  const [volumeOpen, setVolumeOpen] = useState(false)
  const closeTimer = useRef(0)
  const keepOpen = () => {
    window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => setVolumeOpen(false), 3500)
  }
  useEffect(() => () => window.clearTimeout(closeTimer.current), [])
  const onSpeaker = () => {
    const touch = !window.matchMedia('(hover: hover)').matches
    if (touch && !volumeOpen) {
      setVolumeOpen(true)
      keepOpen()
      return
    }
    if (touch) keepOpen()
    onToggleMute()
  }

  // Cada botão do player, pelo nome (a ordem e quais aparecem são escolhidas
  // pela pessoa no modo de edição).
  const renderItem = (id: ItemId) => {
    switch (id) {
      case 'cover': {
        const size = coverShown
        const r = Math.round(size * 0.22)
        return (
          <button
            type="button"
            className="music-player__cover"
            onClick={() => setOpen((value) => !value)}
            aria-label={track ? `${track.trackName} · ${track.artistName}` : 'Música'}
            title={track ? `${track.trackName} · ${track.artistName}` : undefined}
            style={{ width: size, height: size }}
          >
            {track?.artworkUrl100 ? (
              <img
                src={artwork(track.artworkUrl100, size)}
                alt=""
                style={{ borderRadius: Math.max(4, r - 4) }}
              />
            ) : (
              <span aria-hidden style={{ borderRadius: Math.max(4, r - 4) }}>
                ♪
              </span>
            )}
            {/* contorno da capa que vai se preenchendo com o progresso da música */}
            <svg viewBox={`0 0 ${size} ${size}`} aria-hidden>
              <rect
                className="music-player__ring-track"
                x="1"
                y="1"
                width={size - 2}
                height={size - 2}
                rx={r}
              />
              <rect
                className="music-player__ring"
                x="1"
                y="1"
                width={size - 2}
                height={size - 2}
                rx={r}
                pathLength={1}
                style={{ strokeDashoffset: 1 - progress }}
              />
            </svg>
          </button>
        )
      }
      case 'prev':
        return (
          <button
            type="button"
            className="music-player__button"
            onClick={onPrevious}
            aria-label="Música anterior"
            title="Anterior"
          >
            <PrevIcon size={22} />
          </button>
        )
      case 'play':
        return (
          <button
            type="button"
            className="music-player__button"
            onClick={onPlayPause}
            aria-label={playing && !muted ? 'Pausar' : 'Tocar'}
            title={playing && !muted ? 'Pausar' : 'Tocar'}
          >
            {playing && !muted ? <PauseIcon size={22} /> : <PlayIcon size={22} />}
          </button>
        )
      case 'next':
        return (
          <button
            type="button"
            className="music-player__button"
            onClick={onNext}
            aria-label="Próxima música"
            title="Próxima"
          >
            <NextIcon size={22} />
          </button>
        )
      case 'volume':
        return (
          <div className={`music-player__volume ${volumeOpen ? 'is-open' : ''}`}>
            <button
              type="button"
              className="music-player__button"
              onClick={onSpeaker}
              aria-pressed={muted}
              aria-label={muted ? 'Ligar música' : 'Desligar música'}
              title={muted ? 'Ligar som' : 'Desligar som'}
            >
              {muted || volume === 0 ? <MutedIcon size={22} /> : <VolumeIcon size={22} />}
            </button>
            <span className="music-player__slider">
              <ElasticSlider
                orientation="vertical"
                value={muted ? 0 : Math.round(volume * 100)}
                startingValue={0}
                maxValue={100}
                onChange={(v) => {
                  onVolume(v / 100)
                  keepOpen()
                }}
                valuePosition="none"
                thickness={5}
                activeThickness={10}
                restOpacity={0.75}
                maxStretch={24}
                wheel
                trackColor="rgb(255 255 255 / 0.16)"
                rangeColor="rgb(255 255 255 / 0.85)"
                ariaLabel="Volume"
              />
            </span>
          </div>
        )
      case 'list':
        return (
          <button
            type="button"
            className={`music-player__button ${open ? 'is-active' : ''}`}
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-label={open ? 'Fechar lista de músicas' : 'Abrir lista de músicas'}
            title="Músicas"
          >
            {open ? <CloseIcon size={22} /> : <PlaylistIcon size={22} />}
          </button>
        )
    }
  }

  const innerW = boxW - PAD * 2 - CUSTOM
  const innerH = boxH - PAD * 2
  // Botões soltos encaixam numa grade invisível que cobre a caixinha toda,
  // com colunas e linhas igualmente espaçadas: assim tudo fica alinhado e
  // simétrico. A capa encaixa no começo, no meio ou no fim de cada eixo.
  const SLOT_GAP = 12
  const slotCenters = (len: number) => {
    const k = Math.max(1, Math.floor((len + SLOT_GAP) / (cell + SLOT_GAP)))
    return Array.from({ length: k }, (_, i) => (len * (i + 0.5)) / k)
  }
  type Rect = { l: number; t: number; r: number; b: number }
  const overlaps = (a: Rect, b: Rect) =>
    a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1
  const rectAt = (x: number, y: number, size: number): Rect => ({
    l: x,
    t: y,
    r: x + size,
    b: y + size,
  })
  const xsC = slotCenters(innerW)
  const ysC = slotCenters(innerH)
  // casas da grade para botões, em ordem de leitura
  const slots = ysC.flatMap((cy) => xsC.map((cx) => ({ x: cx - cell / 2, y: cy - cell / 2 })))
  // lugares possíveis para a capa: borda alinhada à primeira/última coluna ou centro
  const coverSpots = (() => {
    const axis = (len: number, centers: number[]) => {
      const free = Math.max(0, len - coverShown)
      const edge = Math.max(0, Math.min(free / 2, centers[0] - cell / 2))
      return [edge, free / 2, free - edge]
    }
    const ax = axis(innerW, xsC)
    const ay = axis(innerH, ysC)
    return ay.flatMap((y) => ax.map((x) => ({ x, y })))
  })()

  // Posição final de cada botão solto: a casa livre mais perto de onde foi
  // largado, sem nunca ficar por cima de outro (a capa é posicionada primeiro).
  const placed = new Map<ItemId, { x: number; y: number; size: number }>()
  const placeAt = (id: ItemId, wantX: number, wantY: number) => {
    const size = id === 'cover' ? coverShown : cell
    const spots = id === 'cover' ? coverSpots : slots
    const taken = [...placed.values()].map((p) => rectAt(p.x, p.y, p.size))
    const sorted = [...spots].sort(
      (a, b) => Math.hypot(a.x - wantX, a.y - wantY) - Math.hypot(b.x - wantX, b.y - wantY),
    )
    const spot = sorted.find((sp) => !taken.some((t) => overlaps(t, rectAt(sp.x, sp.y, size))))
    if (!spot) return false
    placed.set(id, { ...spot, size })
    return true
  }
  for (const id of [...freeItems].sort((a, b) => (a === 'cover' ? -1 : b === 'cover' ? 1 : 0))) {
    const size = id === 'cover' ? coverShown : cell
    const p = layout.pos![id]!
    if (!placeAt(id, p[0] * Math.max(0, innerW - size), p[1] * Math.max(0, innerH - size))) {
      const sp = slots[0]
      placed.set(id, { x: sp.x, y: sp.y, size })
    }
  }

  // Os botões automáticos desviam dos soltos: ficam na maior faixa livre
  // (à esquerda, à direita, acima ou abaixo dos soltos). Se não couberem em
  // nenhuma faixa, também vão para as casas livres da grade.
  const flowArea = (() => {
    const all = { x: 0, y: 0, w: innerW, h: innerH }
    if (placed.size === 0 || flowItems.length === 0) return { ...all, p: arr }
    const rects = [...placed.values()].map((p) => rectAt(p.x, p.y, p.size))
    const minL = Math.min(...rects.map((r) => r.l))
    const maxR = Math.max(...rects.map((r) => r.r))
    const minT = Math.min(...rects.map((r) => r.t))
    const maxB = Math.max(...rects.map((r) => r.b))
    const regions = [
      { x: 0, y: 0, w: minL - SEP, h: innerH },
      { x: maxR + SEP, y: 0, w: innerW - maxR - SEP, h: innerH },
      { x: 0, y: 0, w: innerW, h: minT - SEP },
      { x: 0, y: maxB + SEP, w: innerW, h: innerH - maxB - SEP },
    ].filter((r) => r.w > 0 && r.h > 0)
    let best: (typeof all & { p: typeof arr }) | null = null
    let bestArea = -1
    for (const r of regions) {
      const p = choose(r.w, r.h, coverShown)
      if (fitsIn(p, r.w, r.h) && r.w * r.h > bestArea) {
        bestArea = r.w * r.h
        best = { ...r, p }
      }
    }
    return best
  })()
  if (!flowArea) {
    // sem faixa livre: capa e botões automáticos ocupam as casas livres
    const order = [...flowItems].sort((a, b) => (a === 'cover' ? -1 : b === 'cover' ? 1 : 0))
    for (const id of order) {
      const start = id === 'cover' ? coverSpots[0] : slots[0]
      // se a grade lotar, o botão não aparece (nunca fica por cima de outro)
      placeAt(id, start.x, start.y)
    }
  }
  const cellStyle = (id: ItemId): CSSProperties | undefined => {
    const size = id === 'cover' ? coverShown : cell
    const base = id === 'cover' ? { width: size, height: size } : {}
    const f = placed.get(id)
    if (!f) return id === 'cover' ? base : undefined
    return { ...base, position: 'absolute', left: f.x, top: f.y }
  }
  const renderCell = (id: ItemId) => {
    const hidden = layout.hidden.includes(id)
    return (
      <div
        key={id}
        data-id={id}
        className={`music-player__item ${hidden ? 'is-hidden' : ''} ${dragId === id ? 'is-dragging' : ''} ${dropTarget === id ? 'is-target' : ''} `}
        style={cellStyle(id)}
        onPointerDown={editing ? (e) => onItemPointerDown(e, id) : undefined}
        onClickCapture={
          editing
            ? (e) => {
                // editando: os botões não funcionam; tocar oculta/mostra
                e.preventDefault()
                e.stopPropagation()
                if (!dragMoved.current) toggleHidden(id)
              }
            : undefined
        }
      >
        {renderItem(id)}
        {editing && id === 'cover' && (
          <span
            className="music-player__cover-resize"
            onPointerDown={onCoverResizePointerDown}
            onClick={(e) => e.stopPropagation()}
            role="separator"
            aria-label="Arraste para mudar o tamanho da capa"
          />
        )}
        {editing && (
          <span className="music-player__badge" aria-hidden>
            {hidden ? '+' : '−'}
          </span>
        )}
      </div>
    )
  }
  const renderGroup = (ids: ItemId[], c: number) =>
    ids.length > 0 && (
      <div
        className="music-player__group"
        style={{ gridTemplateColumns: `repeat(${c}, var(--cell))` }}
      >
        {ids.map(renderCell)}
      </div>
    )

  return (
    <div
      className={`music-player ${intro ? 'is-intro' : ''} ${open ? 'is-open' : ''} ${playing && !muted ? 'is-playing' : ''}`}
    >
      <div
        className="music-player__panel"
        aria-hidden={!open}
        style={{ maxHeight: `min(440px, ${window.innerHeight - boxH - 16 - 12 - HEADER}px)` }}
      >
        <div className="music-player__head">
          <span>Playlist</span>
          <span className="music-player__count">
            {tracks.length} {tracks.length === 1 ? 'música' : 'músicas'}
          </span>
        </div>
        <ul className="music-player__list" ref={listRef}>
          {tracks.map((track, i) => {
            const current = i === index
            return (
              <li key={track.previewUrl}>
                <button
                  type="button"
                  className={`music-player__track ${current ? 'is-current' : ''}`}
                  onClick={() => onSelect(i)}
                  aria-current={current}
                >
                  {track.artworkUrl100 ? (
                    <img src={track.artworkUrl100} alt="" width={46} height={46} />
                  ) : (
                    <span className="music-player__art" aria-hidden>
                      ♪
                    </span>
                  )}
                  <span className="music-player__meta">
                    <span className="music-player__name">{track.trackName}</span>
                    <span className="music-player__artist">{track.artistName}</span>
                  </span>
                  {current && playing && !muted && (
                    <span className="music-player__eq" aria-label="tocando">
                      <i />
                      <i />
                      <i />
                    </span>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
        <a
          className="music-player__apple"
          href={APPLE_MUSIC_PLAYLIST_URL}
          target="_blank"
          rel="noreferrer"
        >
          Ouvir a playlist completa no Apple Music ↗
        </a>
      </div>

      <div
        ref={barRef}
        className={`music-player__buttons ${editing ? 'is-editing' : ''} ${compact ? 'is-compact' : ''}`}
        onPointerDown={onBarPointerDown}
        onPointerUp={cancelLongPress}
        onPointerLeave={cancelLongPress}
        onPointerCancel={cancelLongPress}
        style={
          {
            width: boxW,
            '--cell': `${cell}px`,
          } as CSSProperties
        }
      >
        {/* Alça de redimensionar (canto de cima à esquerda), só editando. */}
        {editing && (
          <span
            className="music-player__resize"
            onPointerDown={onResizePointerDown}
            aria-label="Arraste para mudar o tamanho do player"
            role="separator"
          />
        )}
        {/* Modo de edição: tamanho do player e "Pronto", dentro da própria caixinha. */}
        {editing && (
          <div className="music-player__edit">
            <div className="music-player__sizes" role="radiogroup" aria-label="Tamanho dos botões">
              {(['p', 'm', 'g'] as const).map((size) => (
                <button
                  key={size}
                  type="button"
                  role="radio"
                  aria-checked={layout.size === size}
                  className={layout.size === size ? 'is-active' : ''}
                  onClick={() => saveLayout({ ...layout, size })}
                >
                  {size.toUpperCase()}
                </button>
              ))}
            </div>
            <span className="music-player__edit-hint">
              arraste para qualquer lugar · para fora: volta ao automático · toque oculta
            </span>
            <button
              type="button"
              className="music-player__reset"
              onClick={() => saveLayout(DEFAULT_LAYOUT)}
              title="Voltar ao padrão"
            >
              Padrão
            </button>
            <button type="button" className="music-player__done" onClick={() => setEditing(false)}>
              Pronto
            </button>
          </div>
        )}

        <div
          className="music-player__items"
          ref={itemsRef}
          style={{ width: innerW, height: innerH }}
        >
          {flowArea && (
            <div
              className="music-player__flow"
              style={{
                flexDirection: flowArea.p.dir,
                left: flowArea.x,
                top: flowArea.y,
                width: flowArea.w,
                height: flowArea.h,
              }}
            >
              {renderGroup(groupA, flowArea.p.colsA)}
              {hasCover && renderCell('cover')}
              {renderGroup(groupB, flowArea.p.colsB)}
            </div>
          )}
          {[...placed.keys()].map(renderCell)}
          {/* Botão de personalizar o player (vira "pronto" ao editar). */}
          {!editing && !compact && (
            <button
              type="button"
              className="music-player__customize"
              onClick={() => setEditing(true)}
              aria-label="Personalizar o player"
              title="Personalizar"
            >
              <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden>
                <circle cx="12" cy="5" r="1.6" />
                <circle cx="12" cy="12" r="1.6" />
                <circle cx="12" cy="19" r="1.6" />
              </svg>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
