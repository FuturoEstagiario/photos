import { useEffect, useId, useRef, useState } from 'react'
import type { Photo } from '../../config/photos'
import { formatAperture, takenAtParts } from '../../services/gallery'
import './PhotoInfo.css'

const MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
]

/** "iPhone 15 Pro back triple camera 6.765mm f/1.78" → "câmera traseira · 6.765mm f/1.78" */
function lensName(lens?: string, camera?: string) {
  if (!lens) return undefined
  let name = camera && lens.startsWith(camera) ? lens.slice(camera.length).trim() : lens
  name = name
    .replace(/^back (dual |triple )?camera/i, 'câmera traseira ·')
    .replace(/^front (TrueDepth )?camera/i, 'câmera frontal ·')
  return name.replace(/·\s*$/, '').trim() || undefined
}

/**
 * Linha de dados embaixo da foto. Nas fotos enviadas (com dados da câmera),
 * vira um botão que abre a ficha completa.
 */
export function PhotoInfo({ photo }: { photo: Photo }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  const panelId = useId()
  const exif = photo.exif

  // fecha ao trocar de foto, tocar fora ou apertar Esc
  const [shownFor, setShownFor] = useState(photo.id)
  if (shownFor !== photo.id) {
    setShownFor(photo.id)
    setOpen(false)
  }
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!exif || !photo.meta) return <span className="photo-info__text">{photo.meta}</span>

  const date = takenAtParts(exif.takenAt)
  const mm = (n: number) => `${n.toFixed(1).replace('.', ',')}mm`
  const rows: [string, string | null | undefined][] = [
    ['Câmera', exif.camera],
    ['Lente', lensName(exif.lens, exif.camera)],
    [
      'Distância focal',
      exif.focalLength35
        ? `${exif.focalLength35}mm${exif.focalLength ? ` (equivalente; real ${mm(exif.focalLength)})` : ''}`
        : exif.focalLength
          ? mm(exif.focalLength)
          : undefined,
    ],
    ['Abertura', formatAperture(exif.aperture)],
    ['Velocidade', exif.exposure && `${exif.exposure}${exif.exposure.endsWith('s') ? '' : 's'}`],
    ['ISO', exif.iso?.toString()],
    ['Data', date && `${date.day} de ${MONTHS[date.month - 1]} de ${date.year}`],
    ['Hora', date?.time],
    ['Local', photo.caption || undefined],
  ]

  return (
    <span className="photo-info" ref={box}>
      <button
        type="button"
        className="photo-info__text"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        title="Dados da foto"
      >
        <span className="photo-info__icon" aria-hidden>
          i
        </span>
        {photo.meta}
      </button>
      {open && (
        <dl className="photo-info__panel" id={panelId}>
          {rows
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
        </dl>
      )}
    </span>
  )
}
