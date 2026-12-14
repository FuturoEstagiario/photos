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

/**
 * No iPhone/iPad o volume de um <audio> é só leitura (sempre 1): quem manda é o
 * botão de volume do aparelho. Detectamos isso para não ficar preso em volume 0.
 */
function canControlVolume(audio: HTMLAudioElement) {
  const before = audio.volume
  audio.volume = 0.5
  const ok = audio.volume === 0.5
  audio.volume = before
  return ok
}

/**
 * Toca um áudio de fundo em loop, começando na primeira interação.
 *
 * Usa um <audio> simples (sem Web Audio API): assim o som sai mesmo com o
 * iPhone no silencioso e funciona igual no Safari e no Chrome do iOS.
 * O fade-in acontece onde o navegador deixa controlar o volume (computador e
 * Android). No iPhone a música entra direto no volume do aparelho.
 */
export function useAmbientAudio({ src, fadeSeconds = 4 }: Options) {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const fadeFrame = useRef<number | undefined>(undefined)
  const volumeControl = useRef(true)

  const started = useRef(false) // já tocou alguma vez
  const mutedRef = useRef(false) // usuário desligou o som
  const duckedRef = useRef(false) // outro áudio (ex.: playlist) está em foco

  const [muted, setMutedState] = useState(false)
  const [playing, setPlaying] = useState(false)

  const shouldPlay = () => !mutedRef.current && !duckedRef.current

  // Cria o <audio> assim que o endereço chega, para já ir carregando.
  useEffect(() => {
    if (!src) return
    const audio = new Audio(src)
    audio.loop = true
    audio.preload = 'auto'
    audio.addEventListener('playing', () => setPlaying(true))
    audio.addEventListener('pause', () => setPlaying(false))
    volumeControl.current = canControlVolume(audio)
    if (volumeControl.current) audio.volume = 0
    audioRef.current = audio
    return () => {
      audio.pause()
      if (audioRef.current === audio) audioRef.current = null
    }
  }, [src])

  const fadeTo = useCallback((value: number, seconds: number, onDone?: () => void) => {
    const audio = audioRef.current
    if (!audio) return
    if (fadeFrame.current) window.cancelAnimationFrame(fadeFrame.current)
    if (!volumeControl.current) {
      onDone?.()
      return
    }
    const from = audio.volume
    const startAt = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, (now - startAt) / (seconds * 1000))
      audio.volume = from + (value - from) * t
      if (t < 1) fadeFrame.current = window.requestAnimationFrame(step)
      else onDone?.()
    }
    fadeFrame.current = window.requestAnimationFrame(step)
  }, [])

  // play() precisa ser chamado direto dentro do toque, sem esperar nada antes:
  // o navegador do iPhone bloqueia o som se a chamada vier depois.
  const play = useCallback(() => {
    const audio = audioRef.current
    if (!audio) return Promise.reject(new Error('áudio ainda não carregou'))
    return audio.play().then(() => {
      started.current = true
      fadeTo(1, fadeSeconds)
    })
  }, [fadeSeconds, fadeTo])

  const stop = useCallback(() => {
    fadeTo(0, fadeSeconds / 2, () => {
      if (!shouldPlay()) audioRef.current?.pause()
    })
  }, [fadeSeconds, fadeTo])

  const sync = useCallback(() => {
    if (!shouldPlay()) stop()
    else if (started.current) play().catch(() => {})
  }, [play, stop])

  /** Liga/desliga o som (botão de mudo). */
  const setMuted = useCallback(
    (value: boolean) => {
      mutedRef.current = value
      setMutedState(value)
      if (!value && !started.current) play().catch(() => {})
      else sync()
    },
    [play, sync],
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
      if (started.current || busy || !shouldPlay() || !audioRef.current) return
      busy = true
      play()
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
  }, [play])

  // Pausa quando a aba vai para segundo plano e volta quando o usuário retorna.
  useEffect(() => {
    const onVisibility = () => {
      const audio = audioRef.current
      if (!audio || !started.current) return
      if (document.hidden) audio.pause()
      else if (shouldPlay()) audio.play().catch(() => {})
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  useEffect(() => {
    return () => {
      if (fadeFrame.current) window.cancelAnimationFrame(fadeFrame.current)
    }
  }, [])

  return { muted, playing, setMuted, setDucked }
}
