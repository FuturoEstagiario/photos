import { useCallback, useEffect, useRef, useState } from 'react'

type Options = {
  src: string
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

export function useAmbientAudio({ src, fadeSeconds = 4 }: Options) {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const ctxRef = useRef<AudioContext | null>(null)
  const gainRef = useRef<GainNode | null>(null)
  const pauseTimer = useRef<number | undefined>(undefined)

  const started = useRef(false) // já houve a primeira interação
  const mutedRef = useRef(false) // usuário desligou o som
  const duckedRef = useRef(false) // outro áudio (ex.: playlist) está em foco

  const [muted, setMutedState] = useState(false)

  // O volume é controlado por um GainNode (Web Audio API) porque o Safari do
  // iPhone ignora audio.volume. O fade vai de 0 até 100% do volume do aparelho.
  const ensureGraph = useCallback(() => {
    if (ctxRef.current) return
    // No iPhone, áudio da Web Audio API fica mudo com a chave de silencioso ligada.
    // 'playback' faz o site tocar como um player de música (Safari 16.4+).
    const nav = navigator as Navigator & { audioSession?: { type: string } }
    if (nav.audioSession) nav.audioSession.type = 'playback'
    const audio = new Audio(src)
    audio.loop = true
    audio.preload = 'auto'
    const ctx = new AudioContext()
    const gain = ctx.createGain()
    gain.gain.value = 0
    ctx.createMediaElementSource(audio).connect(gain).connect(ctx.destination)
    audioRef.current = audio
    ctxRef.current = ctx
    gainRef.current = gain
  }, [src])

  const rampTo = useCallback((value: number, seconds: number) => {
    const ctx = ctxRef.current
    const gain = gainRef.current
    if (!ctx || !gain) return
    const now = ctx.currentTime
    gain.gain.cancelScheduledValues(now)
    gain.gain.setValueAtTime(gain.gain.value, now)
    gain.gain.linearRampToValueAtTime(value, now + seconds)
  }, [])

  const shouldPlay = () => started.current && !mutedRef.current && !duckedRef.current

  // play() e resume() precisam ser chamados juntos, dentro do mesmo toque:
  // o Safari do iPhone bloqueia o som se um deles esperar o outro terminar.
  const startPlayback = useCallback(() => {
    ensureGraph()
    return Promise.all([audioRef.current!.play(), ctxRef.current!.resume()])
  }, [ensureGraph])

  const fadeIn = useCallback(async () => {
    window.clearTimeout(pauseTimer.current)
    await startPlayback()
    rampTo(1, fadeSeconds)
  }, [startPlayback, fadeSeconds, rampTo])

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
    if (shouldPlay()) fadeIn().catch(() => {})
    else fadeOut()
  }, [fadeIn, fadeOut])

  /** Liga/desliga o som (botão de mudo). */
  const setMuted = useCallback(
    (value: boolean) => {
      mutedRef.current = value
      setMutedState(value)
      sync()
    },
    [sync],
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
    let unlocking = false
    const unlock = () => {
      // pointerdown e click chegam juntos; evita iniciar duas vezes.
      if (started.current || unlocking) return
      unlocking = true
      startPlayback()
        .then(() => {
          started.current = true
          UNLOCK_EVENTS.forEach((e) => window.removeEventListener(e, unlock))
          if (shouldPlay()) rampTo(1, fadeSeconds)
          else audioRef.current?.pause()
        })
        .catch(() => {
          // O navegador ainda não liberou o som; tenta de novo na próxima interação.
          unlocking = false
        })
    }
    UNLOCK_EVENTS.forEach((e) => window.addEventListener(e, unlock, { passive: true }))
    return () => UNLOCK_EVENTS.forEach((e) => window.removeEventListener(e, unlock))
  }, [startPlayback, fadeSeconds, rampTo])

  // Pausa quando a aba vai para segundo plano e volta quando o usuário retorna.
  useEffect(() => {
    const onVisibility = () => {
      const ctx = ctxRef.current
      if (!ctx) return
      if (document.hidden) ctx.suspend()
      else if (shouldPlay()) ctx.resume()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  // Libera recursos ao sair da página.
  useEffect(() => {
    return () => {
      window.clearTimeout(pauseTimer.current)
      audioRef.current?.pause()
      ctxRef.current?.close()
    }
  }, [])

  return { muted, setMuted, setDucked }
}
