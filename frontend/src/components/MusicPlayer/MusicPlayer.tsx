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
type Layout = { order: ItemId[]; hidden: ItemId[]; w?: number; h?: number }
const ALL_ITEMS: ItemId[] = ['cover', 'prev', 'play', 'next', 'volume', 'list']
const DEFAULT_LAYOUT: Layout = { order: ALL_ITEMS, hidden: [] }
const LAYOUT_KEY = 'photos:player-layout'
const PAD = 10 // respiro interno da caixinha (px)
const GAP = 3 // espaço entre os botões (px)
const MIN_CELL = 30 // menor botão possível (px)
const DEFAULT_CELL = 50 // tamanho padrão de cada botão (px)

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
      w: num(saved.w),
      h: num(saved.h),
    }
  } catch {
    return DEFAULT_LAYOUT
  }
}

/**
 * Organiza os botões dentro da caixinha: testa de 1 a N colunas e fica com a
 * arrumação em que os botões ficam maiores. Com duas linhas ou mais, a capa
 * vira um quadrado grande (ocupa 2×2).
 */
function arrange(n: number, hasCover: boolean, w: number, h: number) {
  const innerW = w - PAD * 2
  const innerH = h - PAD * 2
  let best = { cols: n, rows: 1, cell: MIN_CELL, bigCover: false }
  let bestScore = 0
  for (let cols = 1; cols <= n; cols++) {
    for (const bigCover of hasCover && cols >= 2 ? [false, true] : [false]) {
      const cells = n + (bigCover ? 3 : 0)
      const rows = Math.ceil(cells / cols)
      if (bigCover && rows < 2) continue
      const cell = Math.min((innerW - GAP * (cols - 1)) / cols, (innerH - GAP * (rows - 1)) / rows)
      // a capa grande vale um pouco mais: com espaço, ela aparece em destaque
      const score = cell * (bigCover ? 1.3 : 1)
      if (score > bestScore) {
        bestScore = score
        best = { cols, rows, cell, bigCover }
      }
    }
  }
  return { ...best, cell: Math.max(MIN_CELL, Math.floor(best.cell)) }
}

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

  const [layout, setLayout] = useState<Layout>(loadLayout)
  const saveLayout = (next: Layout) => {
    setLayout(next)
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(next))
    } catch {
      // sem armazenamento: vale só nesta visita
    }
  }
  const [editing, setEditing] = useState(false)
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
    if (editing) return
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
    const startX = event.clientX
    const startY = event.clientY
    let target: ItemId | null = null
    dragMoved.current = false
    const move = (e: PointerEvent) => {
      const dx = e.clientX - startX
      const dy = e.clientY - startY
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
      if (dragMoved.current && target) {
        const order = layout.order.filter((o) => o !== id)
        const at = layout.order.indexOf(target)
        const from = layout.order.indexOf(id)
        // vai para o lugar do botão de destino (antes dele ou depois, conforme o sentido)
        order.splice(from < at ? order.indexOf(target) + 1 : order.indexOf(target), 0, id)
        saveLayout({ ...layout, order })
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
  const n = items.length
  const hasCover = items.includes('cover')
  const autoW = PAD * 2 + n * DEFAULT_CELL + (n - 1) * GAP + 14
  const autoH = PAD * 2 + DEFAULT_CELL
  const maxW = () => window.innerWidth - 24
  const maxH = () => Math.max(autoH, window.innerHeight * 0.6)
  const boxW = Math.min(layout.w ?? autoW, maxW())
  const boxH = Math.min(layout.h ?? autoH, maxH())
  const grid = arrange(n, hasCover, boxW - (editing ? 0 : 14), boxH)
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
      const minW = PAD * 2 + MIN_CELL * 2 + GAP
      next = {
        w: Math.round(Math.min(maxW(), Math.max(minW, w0 - (e.clientX - startX)))),
        h: Math.round(Math.min(maxH(), Math.max(PAD * 2 + MIN_CELL, h0 - (e.clientY - startY)))),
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
      case 'cover':
        return (
          <button
            type="button"
            className="music-player__cover"
            onClick={() => setOpen((value) => !value)}
            aria-label={track ? `${track.trackName} · ${track.artistName}` : 'Música'}
            title={track ? `${track.trackName} · ${track.artistName}` : undefined}
          >
            {track?.artworkUrl100 ? (
              <img src={track.artworkUrl100} alt="" width={46} height={46} />
            ) : (
              <span aria-hidden>♪</span>
            )}
            {/* contorno da capa que vai se preenchendo com o progresso da música */}
            <svg viewBox="0 0 44 44" aria-hidden>
              <rect
                className="music-player__ring-track"
                x="1"
                y="1"
                width="42"
                height="42"
                rx="11"
              />
              <rect
                className="music-player__ring"
                x="1"
                y="1"
                width="42"
                height="42"
                rx="11"
                pathLength={1}
                style={{ strokeDashoffset: 1 - progress }}
              />
            </svg>
          </button>
        )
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

  return (
    <div
      className={`music-player ${intro ? 'is-intro' : ''} ${open ? 'is-open' : ''} ${playing && !muted ? 'is-playing' : ''}`}
    >
      <div className="music-player__panel" aria-hidden={!open}>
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
        className={`music-player__buttons ${editing ? 'is-editing' : ''}`}
        onPointerDown={onBarPointerDown}
        onPointerUp={cancelLongPress}
        onPointerLeave={cancelLongPress}
        onPointerCancel={cancelLongPress}
        style={
          {
            width: boxW,
            '--cell': `${grid.cell}px`,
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
            <span className="music-player__edit-hint">
              arraste o canto para redimensionar · os botões para trocar · toque para ocultar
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
          style={{
            gridTemplateColumns: `repeat(${grid.cols}, var(--cell))`,
            gridAutoRows: 'var(--cell)',
            height: boxH - PAD * 2 - (editing ? 0 : 0),
          }}
        >
          {items.map((id) => {
            const hidden = layout.hidden.includes(id)
            return (
              <div
                key={id}
                data-id={id}
                className={`music-player__item ${hidden ? 'is-hidden' : ''} ${dragId === id ? 'is-dragging' : ''} ${dropTarget === id ? 'is-target' : ''} ${id === 'cover' && grid.bigCover ? 'is-big' : ''}`}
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
                {editing && (
                  <span className="music-player__badge" aria-hidden>
                    {hidden ? '+' : '−'}
                  </span>
                )}
              </div>
            )
          })}
          {/* Botão de personalizar o player (vira "pronto" ao editar). */}
          {!editing && (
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
