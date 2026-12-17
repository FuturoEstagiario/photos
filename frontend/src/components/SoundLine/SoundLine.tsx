import { useEffect, useRef } from 'react'
import './SoundLine.css'

type Props = {
  getSpectrum: (out: Float32Array) => boolean
  /** Música tocando? Sem música, a linha assenta reta e o desenho para. */
  active: boolean
}

const POINTS = 48

/**
 * Linha fina que ondula com a música: cada ponto da linha é uma faixa de
 * frequência (graves à esquerda, agudos à direita). Sem som, fica reta.
 */
export function SoundLine({ getSpectrum, active }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const raw = new Float32Array(POINTS)
    const smooth = new Float32Array(POINTS)
    let frame = 0
    let last = performance.now()

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const rect = canvas.getBoundingClientRect()
      size.width = rect.width
      size.height = rect.height
      canvas.width = Math.round(rect.width * dpr)
      canvas.height = Math.round(rect.height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    // Tamanho guardado: medir a cada quadro forçava o navegador a recalcular a
    // página no meio do quadro (logo depois da foto mudar de estilo).
    const size = { width: 0, height: 0 }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)

    let lastDraw = 0
    const minFrameMs = window.matchMedia('(pointer: coarse)').matches ? 32 : 0
    const loop = (now: number) => {
      frame = window.requestAnimationFrame(loop)
      if (minFrameMs && now - lastDraw < minFrameMs) return
      lastDraw = now
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      if (active) getSpectrum(raw)
      else raw.fill(0)
      // Sobe rápido, desce devagar: movimento orgânico, sem tremer.
      for (let i = 0; i < POINTS; i++) {
        const tau = raw[i] > smooth[i] ? 0.06 : 0.35
        smooth[i] += (raw[i] - smooth[i]) * (1 - Math.exp(-dt / tau))
      }

      const { width, height } = size
      const mid = height / 2
      ctx.clearRect(0, 0, width, height)
      ctx.lineWidth = 1.2
      ctx.lineJoin = 'round'
      ctx.strokeStyle = 'rgb(255 255 255 / 0.55)'
      ctx.beginPath()
      ctx.moveTo(0, mid)
      const step = width / (POINTS + 1)
      let px = 0
      let py = mid
      for (let i = 0; i < POINTS; i++) {
        // Afina nas pontas para a linha "nascer" e "morrer" no centro.
        const edge = Math.sin(((i + 1) / (POINTS + 1)) * Math.PI)
        const amp = Math.pow(smooth[i], 1.25) * (height / 2 - 1) * edge
        const x = step * (i + 1)
        const y = mid + (i % 2 === 0 ? -amp : amp)
        ctx.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2)
        px = x
        py = y
      }
      ctx.quadraticCurveTo(px, py, width, mid)
      ctx.stroke()
      // Sem música e já reta: para de desenhar (volta quando a música voltar).
      if (!active && smooth.every((v) => v < 0.002)) window.cancelAnimationFrame(frame)
    }
    frame = window.requestAnimationFrame(loop)
    return () => {
      window.cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [getSpectrum, active])

  return <canvas ref={canvasRef} className="sound-line" aria-hidden />
}
