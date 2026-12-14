import { useCallback, useEffect, useRef, useState } from 'react'

type Options = {
  /** Endereço do áudio. Pode chegar depois (null enquanto carrega). */
  src: string | null
  /** Duração do fade-in em segundos (o fade-out usa metade). */
  fadeSeconds?: number
}

// Eventos em que tentamos começar a música. Toque, clique e tecla liberam o som
// em todos os navegadores. Rolagem (scroll/wheel/touchstart) só libera em alguns:
// no iPhone o WebKit costuma recusar, e aí a tentativa falha em silêncio e a
// música começa no próximo toque.
const UNLOCK_EVENTS = [
  'pointerdown',
  'touchstart',
  'touchend',
  'click',
  'keydown',
  'wheel',
  'scroll',
] as const

const isCrossOrigin = (src: string) => new URL(src, location.href).origin !== location.origin

/**
 * Toca um áudio de fundo em loop, começando na primeira interação com fade-in.
 *
 * O volume é controlado por Web Audio (GainNode) porque o Safari do iPhone ignora
 * `audio.volume`. Áudio de outro domínio só passa pela Web Audio se o servidor
 * enviar CORS; se não enviar, caímos para um <audio> simples, com fade via
 * `audio.volume` (funciona no computador e no Android; no iPhone toca direto).
 */
export function useAmbientAudio({ src, fadeSeconds = 4 }: Options) {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const ctxRef = useRef<AudioContext | null>(null)
  const gainRef = useRef<GainNode | null>(null)
  const fadeFrame = useRef<number | undefined>(undefined)
  const pauseTimer = useRef<number | undefined>(undefined)
  const corsFailed = useRef(false)

  const started = useRef(false) // já tocou alguma vez
  const mutedRef = useRef(false) // usuário desligou o som
  const duckedRef = useRef(false) // outro áudio (ex.: playlist) está em foco
  const srcRef = useRef(src)
  useEffect(() => {
    srcRef.current = src
  }, [src])

  const [muted, setMutedState] = useState(false)
  const [playing, setPlaying] = useState(false)

  const shouldPlay = () => !mutedRef.current && !duckedRef.current

  const teardown = () => {
    audioRef.current?.pause()
    audioRef.current = null
    ctxRef.current?.close()
    ctxRef.current = null
    gainRef.current = null
  }

  const build = useCallback((): boolean => {
    const current = srcRef.current
    if (!current) return false
    if (audioRef.current) return true

    const audio = new Audio()
    audio.loop = true
    audio.preload = 'auto'
    audio.addEventListener('playing', () => setPlaying(true))
    audio.addEventListener('pause', () => setPlaying(false))

    const crossOrigin = isCrossOrigin(current)
    if (!crossOrigin || !corsFailed.current) {
      // No iPhone, Web Audio fica muda com a chave de silencioso ligada;
      // 'playback' faz o site tocar como um player de música (Safari 16.4+).
      const nav = navigator as Navigator & { audioSession?: { type: string } }
      if (nav.audioSession) nav.audioSession.type = 'playback'

      if (crossOrigin) {
        audio.crossOrigin = 'anonymous'
        audio.addEventListener('error', () => {
          // Sem CORS: descarta e, na próxima interação, recria como <audio> simples.
          corsFailed.current = true
          teardown()
        })
      }
      const ctx = new AudioContext()
      const gain = ctx.createGain()
      gain.gain.value = 0
      ctx.createMediaElementSource(audio).connect(gain).connect(ctx.destination)
      ctxRef.current = ctx
      gainRef.current = gain
    } else {
      audio.volume = 0
    }

    audio.src = current
    audioRef.current = audio
    return true
  }, [])

  const rampTo = useCallback((value: number, seconds: number) => {
    const ctx = ctxRef.current
    const gain = gainRef.current
    if (ctx && gain) {
      const now = ctx.currentTime
      gain.gain.cancelScheduledValues(now)
      gain.gain.setValueAtTime(gain.gain.value, now)
      gain.gain.linearRampToValueAtTime(value, now + seconds)
      return
    }
    // Sem Web Audio: fade via audio.volume.
    const audio = audioRef.current
    if (!audio) return
    if (fadeFrame.current) window.cancelAnimationFrame(fadeFrame.current)
    const from = audio.volume
    const startAt = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, (now - startAt) / (seconds * 1000))
      audio.volume = from + (value - from) * t
      if (t < 1) fadeFrame.current = window.requestAnimationFrame(step)
    }
    fadeFrame.current = window.requestAnimationFrame(step)
  }, [])

  // play() e resume() precisam ser chamados juntos, dentro do mesmo toque:
  // o Safari do iPhone bloqueia o som se um deles esperar o outro terminar.
  const startPlayback = useCallback(() => {
    if (!build()) return Promise.reject(new Error('áudio ainda não carregou'))
    window.clearTimeout(pauseTimer.current)
    const tasks: Promise<unknown>[] = [audioRef.current!.play()]
    if (ctxRef.current) tasks.push(ctxRef.current.resume())
    return Promise.all(tasks).then(() => {
      started.current = true
      rampTo(1, fadeSeconds)
    })
  }, [build, fadeSeconds, rampTo])

  const fadeOut = useCallback(() => {
    if (!audioRef.current) return
    const seconds = fadeSeconds / 2
    rampTo(0, seconds)
    window.clearTimeout(pauseTimer.current)
    pauseTimer.current = window.setTimeout(() => {
      if (!shouldPlay()) audioRef.current?.pause()
    }, seconds * 1000)
  }, [fadeSeconds, rampTo])

  const sync = useCallback(() => {
    if (!shouldPlay()) fadeOut()
    else if (started.current) startPlayback().catch(() => {})
  }, [fadeOut, startPlayback])

  /** Liga/desliga o som (botão de mudo). */
  const setMuted = useCallback(
    (value: boolean) => {
      mutedRef.current = value
      setMutedState(value)
      if (!value && !started.current) startPlayback().catch(() => {})
      else sync()
    },
    [startPlayback, sync],
  )

  /** Abaixa a música de fundo enquanto outro áudio está em foco. */
  const setDucked = useCallback(
    (value: boolean) => {
      duckedRef.current = value
      sync()
    },
    [sync],
  )

  // Começa a tocar na primeira interação com a página.
  useEffect(() => {
    let busy = false
    const unlock = () => {
      if (started.current || busy || !shouldPlay() || !srcRef.current) return
      busy = true
      startPlayback()
        .then(() => UNLOCK_EVENTS.forEach((e) => window.removeEventListener(e, unlock)))
        .catch(() => {
          // O navegador ainda não liberou o som; tenta de novo na próxima interação.
        })
        .finally(() => {
          busy = false
        })
    }
    UNLOCK_EVENTS.forEach((e) => window.addEventListener(e, unlock, { passive: true }))
    return () => UNLOCK_EVENTS.forEach((e) => window.removeEventListener(e, unlock))
  }, [startPlayback])

  // Pausa quando a aba vai para segundo plano e volta quando o usuário retorna.
  useEffect(() => {
    const onVisibility = () => {
      const audio = audioRef.current
      if (!audio || !started.current) return
      if (document.hidden) {
        audio.pause()
        ctxRef.current?.suspend()
      } else if (shouldPlay()) {
        ctxRef.current?.resume()
        audio.play().catch(() => {})
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  // Libera recursos ao sair da página.
  useEffect(() => {
    return () => {
      window.clearTimeout(pauseTimer.current)
      if (fadeFrame.current) window.cancelAnimationFrame(fadeFrame.current)
      teardown()
    }
  }, [])

  return { muted, playing, setMuted, setDucked }
}
