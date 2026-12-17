import { PHOTOS, type Photo, type PhotoExif } from '../config/photos'

/**
 * Onde ficam as fotos enviadas pela página escondida. Em produção é /media,
 * que a Vercel repassa para o armazenamento do Neon e guarda em cache
 * (vercel.json). A prévia de testes aponta direto para o armazenamento dela.
 */
export const MEDIA_URL = (
  (import.meta.env.VITE_MEDIA_URL as string | undefined) ?? '/media'
).replace(/\/$/, '')

type ManifestPhoto = {
  id: string
  caption: string
  alt: string
  width: number
  height: number
  src: string
  thumb: string
  wall: string
  blurBg: string
  blurAmb: string
  exif?: PhotoExif
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** "2026-12-10T17:42:03-03:00" → data e hora como foram na câmera (sem converter fuso). */
export function takenAtParts(takenAt?: string) {
  const m = takenAt?.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/)
  if (!m) return null
  const [, year, month, day, hour, minute] = m
  return { year, month: Number(month), day: Number(day), time: `${hour}:${minute}` }
}

export const formatFocal = (exif: PhotoExif) =>
  exif.focalLength35
    ? `${exif.focalLength35}mm`
    : exif.focalLength
      ? `${Math.round(exif.focalLength)}mm`
      : undefined

export const formatAperture = (aperture?: number) =>
  aperture ? `f/${aperture.toFixed(1).replace(/\.0$/, '')}` : undefined

/** "iPhone 15 Pro · 24mm · f/1.8 · 1/500s · dez 2026" */
export function exifLine(exif?: PhotoExif) {
  if (!exif) return ''
  const date = takenAtParts(exif.takenAt)
  return [
    exif.camera,
    formatFocal(exif),
    formatAperture(exif.aperture),
    exif.exposure && `${exif.exposure}${exif.exposure.endsWith('s') ? '' : 's'}`,
    date && `${MONTHS[date.month - 1]} ${date.year}`,
  ]
    .filter(Boolean)
    .join(' · ')
}

const media = (key: string) => `${MEDIA_URL}/${key}`

/** Fotos enviadas pela página escondida (lista vazia se ainda não há ou se não carregou). */
export async function loadGallery(timeoutMs = 3000): Promise<Photo[]> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    // no-cache: o navegador sempre confere com o servidor (a lista muda quando
    // você envia uma foto); a Vercel continua guardando e respondendo rápido
    const response = await fetch(media('photos.json'), {
      signal: controller.signal,
      cache: 'no-cache',
    })
    if (!response.ok) return []
    const body = (await response.json()) as { photos?: ManifestPhoto[] }
    return (body.photos ?? []).map((p) => ({
      id: p.id,
      src: media(p.src),
      thumb: media(p.thumb),
      wall: media(p.wall),
      blurBg: media(p.blurBg),
      blurAmb: media(p.blurAmb),
      alt: p.alt || p.caption,
      width: p.width,
      height: p.height,
      caption: p.caption,
      meta: exifLine(p.exif),
      exif: p.exif,
    }))
  } catch {
    return []
  } finally {
    window.clearTimeout(timer)
  }
}

/**
 * As fotos do site vêm do banco (painel). As do código só aparecem se a lista
 * do banco não carregar ou estiver vazia — ficam de reserva.
 */
export const withGallery = (uploaded: Photo[]) => (uploaded.length ? uploaded : PHOTOS)
