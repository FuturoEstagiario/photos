import { useEffect, useRef } from 'react'
import './AsciiReveal.css'

type Props = {
  /** Foto usada para gerar os caracteres (mesma do fundo). */
  src: string
}

// Do mais vazio ao mais cheio: partes claras da foto viram caracteres "cheios".
const RAMP = ' .·:;-=+*%#@'
const SCRAMBLE = '!<>-_\\/[]{}=+*^?#%@01'

/**
 * Fundo em arte ASCII que ganha vida com o mouse/dedo.
 *
 * - A foto vira uma grade de caracteres coloridos, bem apagada, cobrindo o fundo
 *   como uma textura (desenhada uma vez só, num canvas separado).
 * - Perto do ponteiro os caracteres acendem, crescem e são empurrados para fora,
 *   como uma lente — a "distorção" — e embaralham antes de assentar no caractere
 *   certo (efeito "decodificando").
 * - Ao mexer, fica um rastro que volta devagar ao normal.
 */
export function AsciiReveal({ src }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const base = document.createElement('canvas')
    const bctx = base.getContext('2d')!

    let width = 0
    let height = 0
    let dpr = 1
    let cell = 12
    let radius = 160
    let cols = 0
    let rows = 0
    let chars: string[] = []
    let colors: string[] = []
    let reveal = new Float32Array(0) // 0–1 por célula: quanto está "acesa"
    let scrambleUntil = new Float32Array(0) // até quando a célula embaralha
    let active = false
    let moved = false
    let heat = 0 // atividade recente do ponteiro (para escurecer em volta dele)
    let frame = 0
    let last = performance.now()
    let pointer: { x: number; y: number; px: number; py: number } | null = null
    const image = new Image()

    const font = (size: number) => `500 ${size}px ui-monospace, SFMono-Regular, Menlo, monospace`

    const build = () => {
      const rect = canvas.getBoundingClientRect()
      width = rect.width
      height = rect.height
      dpr = Math.min(2, window.devicePixelRatio || 1)
      for (const c of [canvas, base]) {
        c.width = Math.round(width * dpr)
        c.height = Math.round(height * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      bctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const mobile = width < 640
      cell = mobile ? 10 : 13
      radius = mobile ? 120 : 170
      cols = Math.ceil(width / cell)
      rows = Math.ceil(height / cell)
      reveal = new Float32Array(cols * rows)
      scrambleUntil = new Float32Array(cols * rows)
      if (!image.complete || !image.naturalWidth) return

      // Amostra a foto na resolução da grade (cobrindo a tela, como `cover`).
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
        chars[i] = RAMP[Math.min(RAMP.length - 1, Math.floor(light * RAMP.length))]
        // Cor viva: leva o canal mais forte até ~235.
        const k = Math.min(3, 235 / Math.max(1, r, g, b))
        colors[i] =
          `rgb(${Math.min(255, r * k) | 0} ${Math.min(255, g * k) | 0} ${Math.min(255, b * k) | 0})`
      }

      // Textura de fundo: toda a grade, bem apagada. Desenhada uma vez só.
      bctx.clearRect(0, 0, width, height)
      bctx.font = font(cell)
      bctx.textAlign = 'center'
      bctx.textBaseline = 'middle'
      bctx.globalAlpha = 0.09
      for (let i = 0; i < chars.length; i++) {
        if (chars[i] === ' ') continue
        bctx.fillStyle = colors[i]
        bctx.fillText(chars[i], (i % cols) * cell + cell / 2, ((i / cols) | 0) * cell + cell / 2)
      }
      ctx.clearRect(0, 0, width, height)
      ctx.drawImage(base, 0, 0, width, height)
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
      frame = window.requestAnimationFrame(loop)
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      if (!active || !chars.length) return
      const t = now / 1000

      // Acende as células ao longo do caminho do ponteiro desde o último quadro.
      heat *= Math.exp(-dt / 0.7)
      if (pointer && moved) {
        moved = false
        heat = 1
        const dist = Math.hypot(pointer.x - pointer.px, pointer.y - pointer.py)
        const steps = Math.max(1, Math.ceil(dist / (radius / 4)))
        for (let s = 1; s <= steps; s++) {
          const x = pointer.px + ((pointer.x - pointer.px) * s) / steps
          const y = pointer.py + ((pointer.y - pointer.py) * s) / steps
          const c0 = Math.max(0, Math.floor((x - radius) / cell))
          const c1 = Math.min(cols - 1, Math.floor((x + radius) / cell))
          const r0 = Math.max(0, Math.floor((y - radius) / cell))
          const r1 = Math.min(rows - 1, Math.floor((y + radius) / cell))
          for (let r = r0; r <= r1; r++) {
            for (let c = c0; c <= c1; c++) {
              const d = Math.hypot(c * cell + cell / 2 - x, r * cell + cell / 2 - y) / radius
              if (d >= 1) continue
              const i = r * cols + c
              const strength = 1 - d * d * (3 - 2 * d) // curva suave (smoothstep)
              if (strength > reveal[i] + 0.15) scrambleUntil[i] = t + 0.15 + Math.random() * 0.35
              reveal[i] = Math.max(reveal[i], strength)
            }
          }
        }
        pointer.px = pointer.x
        pointer.py = pointer.y
      }

      ctx.clearRect(0, 0, width, height)
      ctx.drawImage(base, 0, 0, width, height)
      // Escurece suavemente em volta do ponteiro, para os caracteres saltarem.
      if (pointer && heat > 0.02) {
        const shade = ctx.createRadialGradient(
          pointer.x,
          pointer.y,
          0,
          pointer.x,
          pointer.y,
          radius * 1.3,
        )
        shade.addColorStop(0, `rgb(6 6 8 / ${0.6 * heat})`)
        shade.addColorStop(1, 'rgb(6 6 8 / 0)')
        ctx.fillStyle = shade
        ctx.fillRect(pointer.x - radius * 1.3, pointer.y - radius * 1.3, radius * 2.6, radius * 2.6)
      }
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = font(cell)

      const decay = Math.exp(-dt / 0.7)
      let any = false
      for (let i = 0; i < reveal.length; i++) {
        const v = reveal[i]
        if (v < 0.02) {
          reveal[i] = 0
          continue
        }
        any = true
        const c = i % cols
        const r = (i / cols) | 0
        let x = c * cell + cell / 2
        let y = r * cell + cell / 2

        // Lente: empurra os caracteres para longe do ponteiro.
        if (pointer) {
          const dx = x - pointer.x
          const dy = y - pointer.y
          const d = Math.hypot(dx, dy) || 1
          const push = Math.max(0, 1 - d / radius) * cell * 1.6 * v
          x += (dx / d) * push
          y += (dy / d) * push
        }

        // Embaralha por um instante antes de mostrar o caractere certo.
        const scrambling = t < scrambleUntil[i]
        const ch = scrambling
          ? SCRAMBLE[(Math.random() * SCRAMBLE.length) | 0]
          : chars[i] === ' '
            ? '·'
            : chars[i]

        // Cresce perto do ponteiro (por transformação: trocar a fonte a cada
        // caractere seria lento).
        const scale = (1 + v * 0.55) * dpr
        ctx.setTransform(scale, 0, 0, scale, x * dpr, y * dpr)
        ctx.globalAlpha = Math.min(1, 0.15 + v * 1.1)
        ctx.fillStyle = scrambling ? '#ffffff' : colors[i]
        ctx.fillText(ch, 0, 0)
        reveal[i] = v * decay
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.globalAlpha = 1
      if (!any && heat < 0.02) active = false
    }

    image.onload = build
    image.src = src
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
