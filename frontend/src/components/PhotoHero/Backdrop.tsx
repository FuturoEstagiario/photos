import { useEffect, useRef } from 'react'
import { blurOf, type Photo } from '../../config/photos'

const WIDTH = 320 // px do desenho; a placa de vídeo estica até a tela
const FADE_MS = 900
const STEP_MS = 30 // num desfoque, ~30 desenhos por segundo já parecem contínuos

/** Desenha a imagem cobrindo o canvas todo, sem deformar. */
function cover(ctx: CanvasRenderingContext2D, img: CanvasImageSource, iw: number, ih: number) {
  const { width: w, height: h } = ctx.canvas
  const k = Math.max(w / iw, h / ih)
  ctx.drawImage(img, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k)
}

/**
 * Fundo: a foto atual bem desfocada, com fusão ao trocar. É um canvas pequeno
 * esticado: antes era uma imagem do tamanho da tela por foto, redesenhada
 * inteira no começo e no fim de cada troca (um tranco em tela grande).
 */
export function Backdrop({ photos, index }: { photos: Photo[]; index: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const images = useRef(new Map<string, HTMLImageElement>())
  const shown = useRef<HTMLImageElement | null>(null)

  const imageOf = (photo: Photo) => {
    const src = blurOf(photo, 'bg')
    let img = images.current.get(src)
    if (!img) {
      img = new Image()
      img.src = src
      images.current.set(src, img)
    }
    return img
  }

  // arquivos bem pequenos: todos prontos antes da primeira troca
  useEffect(() => {
    photos.forEach(imageOf)
  }, [photos])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const fit = () => {
      const { offsetWidth: w, offsetHeight: h } = canvas
      if (!w || !h) return
      const height = Math.round((WIDTH * h) / w)
      if (canvas.width === WIDTH && canvas.height === height) return
      canvas.width = WIDTH
      canvas.height = height
      const img = shown.current
      if (img) cover(ctx, img, img.naturalWidth, img.naturalHeight)
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])

  const photo = photos[index]
  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || !photo) return
    const img = imageOf(photo)
    if (shown.current === img) return
    let frame = 0
    let cancelled = false
    const start = () => {
      if (cancelled || !img.naturalWidth) return
      const first = !shown.current
      shown.current = img
      if (first || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        cover(ctx, img, img.naturalWidth, img.naturalHeight)
        return
      }
      // parte do que está na tela, mesmo no meio de outra fusão
      // (as duas imagens já do tamanho do desenho: redimensionar só uma vez)
      const { width, height } = canvas
      const layer = (paint: (c: CanvasRenderingContext2D) => void) => {
        const c = document.createElement('canvas')
        c.width = width
        c.height = height
        const cctx = c.getContext('2d')
        if (cctx) paint(cctx)
        return c
      }
      const before = layer((c) => c.drawImage(canvas, 0, 0))
      const after = layer((c) => cover(c, img, img.naturalWidth, img.naturalHeight))
      let began = 0
      let drawn = 0
      const step = (now: number) => {
        began ||= now
        const t = Math.min(1, (now - began) / FADE_MS)
        if (t < 1) frame = window.requestAnimationFrame(step)
        if (t < 1 && now - drawn < STEP_MS) return
        drawn = now
        ctx.globalAlpha = 1
        ctx.drawImage(before, 0, 0, canvas.width, canvas.height)
        ctx.globalAlpha = t * t * (3 - 2 * t)
        ctx.drawImage(after, 0, 0, canvas.width, canvas.height)
        ctx.globalAlpha = 1
      }
      frame = window.requestAnimationFrame(step)
    }
    img.decode().then(start, start)
    return () => {
      cancelled = true
      window.cancelAnimationFrame(frame)
    }
  }, [photo])

  return (
    <div className="hero__backdrop" aria-hidden>
      <canvas ref={canvasRef} className="hero__backdrop-canvas" />
    </div>
  )
}
