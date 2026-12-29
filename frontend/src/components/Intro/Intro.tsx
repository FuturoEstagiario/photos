import { useEffect, useMemo, useRef, useState } from 'react'
import DriftWall from '../DriftWall/DriftWall'
import { wallOf, type Photo } from '../../config/photos'
import { isTyping } from '../../utils/typing'
import { isIntentionalKey } from '../../utils/keys'
import './Intro.css'

type Props = {
  /** As fotos do site. */
  photos: Photo[]
  /** A lista das fotos enviadas já chegou (ou cansou de esperar): pode montar o mural. */
  ready: boolean
  /** Tocou para entrar (antes da foto aparecer): hora de montar o carrossel. */
  onEnter?: () => void
  /** Chamado quando a foto deve começar a aparecer. */
  onOpen: () => void
  /** Clicaram numa foto do muro: o site abre direto nela (pelo id da foto). */
  onPick: (photoId: string) => void
}

const OPEN_MS = 2400
/** Quando a foto começa a surgir por baixo do muro (quase junto com o toque). */
const REVEAL_AT = 150

/** Ordem aleatória (Fisher–Yates). */
function shuffle<T>(list: T[]) {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * As fotos do site, em tamanho pequeno, para o muro da abertura. Cada coluna
 * ganha uma ordem sorteada (muda a cada visita), sem repetir foto seguida na
 * coluna e evitando a mesma foto lado a lado. O muro reparte a lista assim:
 * item i vai para a coluna i % colunas — então a posição (linha r, coluna c)
 * é o item r × colunas + c.
 */
function wallItems(photos: Photo[], columns: number) {
  const n = photos.length
  const rows = Math.max(6, Math.ceil((n * 3) / columns))
  const grid: number[][] = []
  for (let c = 0; c < columns; c++) {
    let best: number[] = []
    let bestClashes = Infinity
    // algumas tentativas para não bater com a coluna da esquerda
    for (let attempt = 0; attempt < 8 && bestClashes > 0; attempt++) {
      const column: number[] = []
      while (column.length < rows) {
        const round = shuffle(photos.map((_, i) => i))
        // emenda de uma rodada na outra: não repete a foto de cima
        if (n > 1 && round[0] === column[column.length - 1]) round.push(round.shift()!)
        column.push(...round)
      }
      column.length = rows
      const clashes = c === 0 ? 0 : column.filter((photo, r) => photo === grid[c - 1][r]).length
      if (clashes < bestClashes) {
        best = column
        bestClashes = clashes
      }
    }
    grid.push(best)
  }
  return Array.from({ length: rows * columns }, (_, i) => {
    const photoIndex = grid[i % columns][Math.floor(i / columns)]
    const photo = photos[photoIndex]
    return { image: wallOf(photo), title: photo.caption, id: photo.id }
  })
}

/** Tamanho dos quadros conforme a tela (celular, tablet, computador). */
// O muro é inclinado, então o lado que fica "longe" encolhe: sobram colunas
// de folga (1,6× a largura da tela) para não abrir buraco na borda.
const wallSize = () => {
  const w = window.innerWidth
  const tile =
    w < 640
      ? { tileWidth: 96, tileHeight: 128, gap: 10 }
      : w < 1100
        ? { tileWidth: 140, tileHeight: 186, gap: 14 }
        : { tileWidth: 170, tileHeight: 226, gap: 18 }
  return { ...tile, columns: Math.ceil((w * 1.6) / (tile.tileWidth + tile.gap)) }
}

/**
 * Qual foto do muro está sob o clique. Com o muro em 3D, o navegador às vezes
 * entrega o clique para a coluna (e não para o quadro), então, se o alvo não
 * for um quadro, procura pela posição: o quadro que contém o ponto e cujo
 * centro está mais perto dele.
 */
const pickTile = (event: { target: EventTarget | null; clientX?: number; clientY?: number }) => {
  const direct = (event.target as Element | null)?.closest?.('[data-item-id]')
  let tile: Element | null = direct ?? null
  const { clientX: x, clientY: y } = event
  if (!tile && x !== undefined && y !== undefined) {
    let best = Infinity
    for (const el of document.querySelectorAll('.intro [data-item-id]')) {
      const r = el.getBoundingClientRect()
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue
      const d = Math.hypot(x - (r.left + r.right) / 2, y - (r.top + r.bottom) / 2)
      if (d < best) {
        best = d
        tile = el
      }
    }
  }
  return tile?.getAttribute('data-item-id') ?? null
}

/**
 * Tela de abertura: um muro inclinado com as fotos do site subindo e descendo
 * em colunas (Drift Wall, do React Bits), que segue o mouse e levanta a foto
 * sob o cursor. No toque o muro avança, se desfoca e some, e a foto aparece
 * por trás. O toque também libera o som no iPhone.
 */
export function Intro({ photos, ready, onEnter, onOpen, onPick }: Props) {
  const [opening, setOpening] = useState(false)
  const [gone, setGone] = useState(false)
  const opened = useRef(false)
  const [size, setSize] = useState(wallSize)
  // O mural é montado uma vez, quando a lista fica pronta, e não muda mais:
  // refazer com as fotos que chegam depois trocava tudo de lugar e travava.
  const [wallPhotos, setWallPhotos] = useState<Photo[] | null>(null)
  if (ready && !wallPhotos) setWallPhotos(photos)
  const items = useMemo(
    () => (wallPhotos ? wallItems(wallPhotos, size.columns) : []),
    [wallPhotos, size.columns],
  )
  useEffect(() => {
    const onResize = () => setSize(wallSize())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const open = (event?: { target: EventTarget | null; clientX?: number; clientY?: number }) => {
    if (opened.current) return
    opened.current = true
    // clicou numa foto do muro? o site já abre nela
    const picked = event ? pickTile(event) : null
    if (picked !== null) onPick(picked)
    onEnter?.()
    setOpening(true)
    window.setTimeout(onOpen, REVEAL_AT)
    window.setTimeout(() => setGone(true), OPEN_MS)
  }

  // Qualquer tecla também abre.
  const openRef = useRef(open)
  useEffect(() => {
    openRef.current = open
  })
  // (Só enquanto a abertura está na tela: depois, a tecla é de quem estiver
  // digitando, como na busca de sugestões.)
  useEffect(() => {
    if (gone) return
    const onKey = (event: KeyboardEvent) => {
      if (!isIntentionalKey(event) || isTyping(event)) return
      window.removeEventListener('keydown', onKey)
      event.preventDefault()
      openRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [gone])

  if (gone) return null

  return (
    <button
      type="button"
      className={`intro ${opening ? 'is-opening' : ''}`}
      onClick={open}
      aria-label="Abrir o site"
    >
      {wallPhotos && (
        <span className="intro__wall" aria-hidden>
          <DriftWall
            items={items}
            {...size}
            radius={12}
            tilt={18}
            turn={-16}
            perspective={1100}
            depth={140}
            speed={34}
            variance={0.45}
            parallax={0.7}
            lift={70}
            fade={0.45}
            dim={0.85}
            overlayColor="#0c0d0b"
            edgeColor="#0c0d0b"
          />
        </span>
      )}

      <span className="intro__words" aria-hidden>
        <span className="intro__title">photos</span>
        <span className="intro__hint">toque para entrar</span>
      </span>
    </button>
  )
}
