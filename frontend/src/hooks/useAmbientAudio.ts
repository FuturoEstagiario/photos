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
 * botão do aparelho. Nesses casos o fade é feito pela Web Audio API.
 */
function canControlVolume() {
  const audio = new Audio()
  audio.volume = 0.5
  return audio.volume === 0.5
}

/** Meio segundo de silêncio em WAV, gerado na hora. */
function silentWavUrl() {
  const sampleRate = 8000
  const samples = sampleRate / 2
  const buffer = new ArrayBuffer(44 + samples)
  const view = new DataView(buffer)
  const write = (offset: number, text: string) =>
    [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)))
  write(0, 'RIFF')
  view.setUint32(4, 36 + samples, true)
  write(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate, true)
  view.setUint16(32, 1, true)
  view.setUint16(34, 8, true) // 8 bits
  write(36, 'data')
  view.setUint32(40, samples, true)
  new Uint8Array(buffer, 44).fill(128) // 128 = silêncio em PCM de 8 bits
  return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }))
}

/**
 * Toca um áudio de fundo em loop, começando na primeira interação, com fade-in.
 *
 * Dois motores:
 * - Computador/Android: um <audio> simples, com fade via `audio.volume`.
 * - iPhone/iPad: o arquivo é baixado e tocado pela Web Audio API, com o fade num
 *   GainNode. Um <audio> de silêncio toca junto para o iOS tratar o site como
 *   player de música — sem ele, a Web Audio fica muda com o aparelho no silencioso.
 *   Se o download falhar, volta para o <audio> simples (sem fade).
 */
export function useAmbientAudio({ src, fadeSeconds = 4 }: Options) {
  const volumeControl = useRef(canControlVolume())

  // Motor <audio>
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const fadeFrame = useRef<number | undefined>(undefined)

  // Motor Web Audio (iOS)
  const fileRef = useRef<ArrayBuffer | null>(null)
  const ctxRef = useRef<AudioContext | null>(null)
  const gainRef = useRef<GainNode | null>(null)
  const sourceRef = useRef<AudioBufferSourceNode | null>(null)
  const silentRef = useRef<HTMLAudioElement | null>(null)
  const pauseTimer = useRef<number | undefined>(undefined)

  const started = useRef(false) // já tocou alguma vez
  const mutedRef = useRef(false) // usuário desligou o som
  const duckedRef = useRef(false) // outro áudio (ex.: playlist) está em foco

  const [muted, setMutedState] = useState(false)
  const [playing, setPlaying] = useState(false)

  const shouldPlay = () => !mutedRef.current && !duckedRef.current
  const canUseWebAudio = () => !volumeControl.current && fileRef.current !== null

  // Prepara o áudio assim que o endereço chega.
  useEffect(() => {
    if (!src) return
    const audio = new Audio(src)
    audio.loop = true
    audio.preload = 'auto'
    audio.addEventListener('playing', () => setPlaying(true))
    audio.addEventListener('pause', () => setPlaying(false))
    if (volumeControl.current) audio.volume = 0
    audioRef.current = audio

    let cancelled = false
    if (!volumeControl.current) {
      fetch(src, { mode: 'cors' })
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((file) => {
          if (!cancelled) fileRef.current = file
        })
        .catch(() => {
          // Sem acesso ao arquivo (CORS): fica no <audio> simples.
        })
    }
    return () => {
      cancelled = true
      audio.pause()
      if (audioRef.current === audio) audioRef.current = null
    }
  }, [src])

  // ---------- Motor <audio> ----------

  const fadeElement = useCallback((value: number, seconds: number, onDone?: () => void) => {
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
      audio.volume = Math.min(1, Math.max(0, from + (value - from) * t))
      if (t < 1) fadeFrame.current = window.requestAnimationFrame(step)
      else onDone?.()
    }
    fadeFrame.current = window.requestAnimationFrame(step)
  }, [])

  // ---------- Motor Web Audio ----------

  const rampGain = (value: number, seconds: number) => {
    const ctx = ctxRef.current
    const gain = gainRef.current
    if (!ctx || !gain) return
    const now = ctx.currentTime
    gain.gain.cancelScheduledValues(now)
    gain.gain.setValueAtTime(gain.gain.value, now)
    gain.gain.linearRampToValueAtTime(value, now + seconds)
  }

  const playWebAudio = useCallback(() => {
    // Tudo que exige o toque do usuário é chamado aqui, sem esperar nada antes.
    if (!ctxRef.current) {
      const nav = navigator as Navigator & { audioSession?: { type: string } }
      if (nav.audioSession) nav.audioSession.type = 'playback'
      const ctx = new AudioContext()
      const gain = ctx.createGain()
      gain.gain.value = 0
      gain.connect(ctx.destination)
      ctxRef.current = ctx
      gainRef.current = gain
      const silent = new Audio(silentWavUrl())
      silent.loop = true
      silentRef.current = silent
    }
    window.clearTimeout(pauseTimer.current)
    const ctx = ctxRef.current
    return Promise.all([silentRef.current!.play(), ctx.resume()]).then(async () => {
      if (!sourceRef.current) {
        const buffer = await ctx.decodeAudioData(fileRef.current!.slice(0))
        const source = ctx.createBufferSource()
        source.buffer = buffer
        source.loop = true
        source.connect(gainRef.current!)
        source.start()
        sourceRef.current = source
      }
      started.current = true
      setPlaying(true)
      rampGain(1, fadeSeconds)
    }).catch((error) => {
      // Se a Web Audio falhar (ex.: formato não decodificado), desiste dela:
      // a próxima interação toca pelo <audio> simples.
      if (!sourceRef.current) {
        silentRef.current?.pause()
        ctx.close()
        ctxRef.current = null
        gainRef.current = null
        fileRef.current = null
      }
      throw error
    })
  }, [fadeSeconds])

  const stopWebAudio = useCallback(() => {
    const seconds = fadeSeconds / 2
    rampGain(0, seconds)
    window.clearTimeout(pauseTimer.current)
    pauseTimer.current = window.setTimeout(() => {
      if (shouldPlay()) return
      ctxRef.current?.suspend()
      silentRef.current?.pause()
      setPlaying(false)
    }, seconds * 1000)
  }, [fadeSeconds])

  // ---------- Controle geral ----------

  const play = useCallback(() => {
    if (ctxRef.current || canUseWebAudio()) return playWebAudio()
    const audio = audioRef.current
    if (!audio) return Promise.reject(new Error('áudio ainda não carregou'))
    return audio.play().then(() => {
      started.current = true
      fadeElement(1, fadeSeconds)
    })
  }, [fadeElement, fadeSeconds, playWebAudio])

  const stop = useCallback(() => {
    if (ctxRef.current) return stopWebAudio()
    fadeElement(0, fadeSeconds / 2, () => {
      if (!shouldPlay()) audioRef.current?.pause()
    })
  }, [fadeElement, fadeSeconds, stopWebAudio])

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
      if (!started.current) return
      const ctx = ctxRef.current
      if (document.hidden) {
        if (ctx) {
          ctx.suspend()
          silentRef.current?.pause()
        } else audioRef.current?.pause()
      } else if (shouldPlay()) {
        if (ctx) {
          ctx.resume()
          silentRef.current?.play().catch(() => {})
        } else audioRef.current?.play().catch(() => {})
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  // Libera recursos ao sair da página.
  useEffect(() => {
    return () => {
      if (fadeFrame.current) window.cancelAnimationFrame(fadeFrame.current)
      window.clearTimeout(pauseTimer.current)
      silentRef.current?.pause()
      ctxRef.current?.close()
    }
  }, [])

  return { muted, playing, setMuted, setDucked }
}
