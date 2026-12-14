import { useEffect, useRef } from 'react'
import './AsciiReveal.css'

type Props = {
  /** Foto usada para gerar os caracteres (mesma do fundo). */
  src: string
}

// Do mais claro ao mais escuro: quanto mais "cheio" o caractere, mais escuro o ponto.
const RAMP = ' .,:;-~=+*ox#%@'
const CELL_DESKTOP = 11
const CELL_MOBILE = 9
const RADIUS = 110 // alcance do mouse/dedo, em px
const FADE_SECONDS = 1.8 // quanto tempo o rastro leva para sumir

/**
 * Fundo que vira arte ASCII por onde o mouse/dedo passa.
 *
 * A foto é reduzida para uma grade (uma célula por caractere); o brilho de cada
 * célula escolhe o caractere e a cor vem da própria foto. Cada célula tem um
 * nível de "revelação" que sobe perto do ponteiro e desce devagar, deixando um
 * rastro. Enquanto sobe, o caractere embaralha — o efeito de distorção.
 */
export function AsciiReveal({ src }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let cols = 0
    let rows = 0
    let cell = CELL_DESKTOP
    let chars: string[] = []
    let colors: string[] = []
    let reveal = new Float32Array(0)
    let active = false
    let frame = 0
    let last = performance.now()
    let pointer: { x: number; y: number; px: number; py: number } | null = null
    let moved = false
    const image = new Image()

    // Gera a grade de caracteres a partir da foto, cobrindo a tela (como `cover`).
    const build = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.round(rect.width * dpr)
      canvas.height = Math.round(rect.height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      cell = rect.width < 640 ? CELL_MOBILE : CELL_DESKTOP
      cols = Math.ceil(rect.width / cell)
      rows = Math.ceil(rect.height / cell)
      reveal = new Float32Array(cols * rows)
      if (!image.complete || !image.naturalWidth) return

      const sample = document.createElement('canvas')
      sample.width = cols
      sample.height = rows
      const sctx = sample.getContext('2d')!
      const scale = Math.max(cols / image.naturalWidth, rows / image.naturalHeight)
      const w = image.naturalWidth * scale
      const h = image.naturalHeight * scale
      sctx.drawImage(image, (cols - w) / 2, (rows - h) / 2, w, h)
      const data = sctx.getImageData(0, 0, cols, rows).data

      chars = new Array(cols * rows)
      colors = new Array(cols * rows)
      for (let i = 0; i < cols * rows; i++) {
        const r = data[i * 4]
        const g = data[i * 4 + 1]
        const b = data[i * 4 + 2]
        const light = (0.299 * r + 0.587 * g + 0.114 * b) / 255
        // Fundo escuro: partes claras da foto viram caracteres "cheios".
        chars[i] = RAMP[Math.min(RAMP.length - 1, Math.floor(light * RAMP.length))]
        // Clareia mantendo a cor viva: leva o canal mais forte até ~230.
        const k = Math.min(3, 230 / Math.max(1, r, g, b))
        const lift = (c: number) => Math.min(255, Math.round(c * k))
        colors[i] = `rgb(${lift(r)} ${lift(g)} ${lift(b)})`
      }
    }

    const onPointer = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      const x = event.clientX - rect.left
      const y = event.clientY - rect.top
      pointer = { x, y, px: pointer?.px ?? x, py: pointer?.py ?? y }
      moved = true
      active = true
    }

    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      frame = window.requestAnimationFrame(loop)
      if (!active || !chars.length) return

      // Revela as células ao longo do caminho do ponteiro (desde o último quadro),
      // para o rastro ficar contínuo mesmo com o mouse rápido.
      // Só revela quando o ponteiro se mexe; parado, o rastro vai sumindo.
      if (pointer && moved) {
        moved = false
        const steps = Math.max(
          1,
          Math.ceil(Math.hypot(pointer.x - pointer.px, pointer.y - pointer.py) / (RADIUS / 3)),
        )
        for (let s = 1; s <= steps; s++) {
          const x = pointer.px + ((pointer.x - pointer.px) * s) / steps
          const y = pointer.py + ((pointer.y - pointer.py) * s) / steps
          const c0 = Math.max(0, Math.floor((x - RADIUS) / cell))
          const c1 = Math.min(cols - 1, Math.floor((x + RADIUS) / cell))
          const r0 = Math.max(0, Math.floor((y - RADIUS) / cell))
          const r1 = Math.min(rows - 1, Math.floor((y + RADIUS) / cell))
          for (let r = r0; r <= r1; r++) {
            for (let c = c0; c <= c1; c++) {
              const d = Math.hypot(c * cell + cell / 2 - x, r * cell + cell / 2 - y) / RADIUS
              if (d >= 1) continue
              const i = r * cols + c
              const strength = (1 - d) * (1 - d) // suave nas bordas
              reveal[i] = Math.max(reveal[i], strength)
            }
          }
        }
        pointer.px = pointer.x
        pointer.py = pointer.y
      }

      const rect = canvas.getBoundingClientRect()
      ctx.clearRect(0, 0, rect.width, rect.height)
      ctx.font = `600 ${cell + 1}px ui-monospace, SFMono-Regular, Menlo, monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'

      const decay = Math.exp(-dt / (FADE_SECONDS / 3))
      let any = false
      for (let i = 0; i < reveal.length; i++) {
        const v = reveal[i]
        if (v < 0.01) continue
        any = true
        const c = i % cols
        const r = (i / cols) | 0
        const x = c * cell
        const y = r * cell
        // Escurece a célula: o fundo desfocado "vira" grade de caracteres.
        ctx.globalAlpha = v * 0.85
        ctx.fillStyle = '#08080a'
        ctx.fillRect(x, y, cell, cell)
        // Distorção: perto do ponteiro o caractere embaralha e treme de leve.
        const glitch = v > 0.6 && Math.random() < (v - 0.6) * 0.5
        const ch = glitch ? RAMP[(Math.random() * RAMP.length) | 0] : chars[i]
        const jitter = glitch ? (Math.random() - 0.5) * cell * 0.4 : 0
        ctx.globalAlpha = Math.min(1, v * 1.8)
        ctx.fillStyle = colors[i]
        ctx.fillText(ch, x + cell / 2 + jitter, y + cell / 2)
        reveal[i] = v * decay
      }
      ctx.globalAlpha = 1
      if (!any) {
        active = false
        ctx.clearRect(0, 0, rect.width, rect.height)
      }
    }

    image.onload = build
    image.src = src
    build()
    const observer = new ResizeObserver(build)
    observer.observe(canvas)
    window.addEventListener('pointermove', onPointer, { passive: true })
    window.addEventListener('pointerdown', onPointer, { passive: true })
    frame = window.requestAnimationFrame(loop)
    return () => {
      window.cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('pointerdown', onPointer)
    }
  }, [src])

  return <canvas ref={canvasRef} className="ascii-reveal" aria-hidden />
}
