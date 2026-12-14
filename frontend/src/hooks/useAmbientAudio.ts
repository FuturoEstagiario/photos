import { useCallback, useEffect, useRef, useState } from 'react'

type Options = {
  /** Endereço do áudio. Pode chegar depois (null enquanto carrega). */
  src: string | null
  /** Duração do fade-in em segundos. */
  fadeSeconds?: number
}

// Eventos em que tentamos começar a música. Toque (ao soltar o dedo), clique e
// tecla liberam o som em todos os navegadores. Rolagem (scroll/wheel) só libera
// em alguns: no iPhone o WebKit recusa, a tentativa falha em silêncio e a música
// começa no próximo toque. (touchstart ficou de fora: no iPhone ele não libera
// o som e atrapalhava o toque seguinte.)
const UNLOCK_EVENTS = ['pointerdown', 'touchend', 'click', 'keydown', 'wheel', 'scroll'] as const

/**
 * No iPhone/iPad o navegador ignora `audio.volume` (quem manda é o botão do
 * aparelho), mesmo quando o valor parece mudar. Nesses casos o fade é feito pela
 * Web Audio API. Vale para Safari e Chrome, que no iOS usam o mesmo motor.
 */
function isIOS() {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
}

function canControlVolume() {
  if (isIOS()) return false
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

const FADE_OUT_SECONDS = 0.8

type Engine = 'element' | 'webaudio'

/**
 * Toca um áudio de fundo em loop, começando na primeira interação, com fade-in.
 *
 * Dois motores — escolhido UM na primeira vez que toca, e usado até o fim:
 * - 'element' (computador/Android): um <audio> simples, fade via `audio.volume`.
 * - 'webaudio' (iPhone/iPad): o arquivo é baixado e tocado pela Web Audio API,
 *   com o fade num GainNode. Um <audio> de silêncio toca junto para o iOS tratar
 *   o site como player de música — sem ele, a Web Audio fica muda no silencioso.
 *   Se o download/decodificação falhar, passa para 'element' (sem fade).
 */
export function useAmbientAudio({ src, fadeSeconds = 4 }: Options) {
  const [volumeControl] = useState(canControlVolume)
  const engine = useRef<Engine | null>(null)

  // Motor 'element'
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const fadeFrame = useRef<number | undefined>(undefined)

  // Motor 'webaudio'
  const fileRef = useRef<Promise<ArrayBuffer> | null>(null)
  const ctxRef = useRef<AudioContext | null>(null)
  const gainRef = useRef<GainNode | null>(null)
  const sourceRef = useRef<AudioBufferSourceNode | null>(null)
  const sourceLoading = useRef<Promise<void> | null>(null)
  const silentRef = useRef<HTMLAudioElement | null>(null)
  const pauseTimer = useRef<number | undefined>(undefined)

  const started = useRef(false) // já tocou alguma vez
  const mutedRef = useRef(false) // som desligado

  const [muted, setMutedState] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [debug, setDebug] = useState('')

  // Prepara o áudio assim que o endereço chega.
  useEffect(() => {
    if (!src) return
    const audio = new Audio(src)
    audio.loop = true
    audio.preload = 'auto'
    audio.addEventListener('playing', () => setPlaying(true))
    audio.addEventListener('pause', () => setPlaying(false))
    if (volumeControl) audio.volume = 0
    audioRef.current = audio

    if (!volumeControl) {
      const file = fetch(src, { mode: 'cors' }).then((r) =>
        r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`)),
      )
      file.catch(() => {}) // erro tratado quando for tocar
      fileRef.current = file
    }
    return () => {
      audio.pause()
      if (audioRef.current === audio) audioRef.current = null
    }
  }, [src, volumeControl])

  // ---------- Motor 'element' ----------

  const fadeElement = useCallback(
    (value: number, seconds: number, onDone?: () => void) => {
      const audio = audioRef.current
      if (!audio) return
      if (fadeFrame.current) window.cancelAnimationFrame(fadeFrame.current)
      if (!volumeControl) {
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
    },
    [volumeControl],
  )

  const playElement = useCallback(() => {
    const audio = audioRef.current
    if (!audio) return Promise.reject(new Error('áudio ainda não carregou'))
    return audio.play().then(() => fadeElement(1, fadeSeconds))
  }, [fadeElement, fadeSeconds])

  const stopElement = useCallback(() => {
    fadeElement(0, FADE_OUT_SECONDS, () => {
      if (mutedRef.current) audioRef.current?.pause()
    })
  }, [fadeElement])

  // ---------- Motor 'webaudio' ----------

  const rampGain = (value: number, seconds: number) => {
    const ctx = ctxRef.current
    const gain = gainRef.current
    if (!ctx || !gain) return
    const now = ctx.currentTime
    gain.gain.cancelScheduledValues(now)
    gain.gain.setValueAtTime(gain.gain.value, now)
    gain.gain.linearRampToValueAtTime(value, now + seconds)
  }

  const teardownWebAudio = () => {
    silentRef.current?.pause()
    silentRef.current = null
    sourceRef.current = null
    sourceLoading.current = null
    gainRef.current = null
    ctxRef.current?.close()
    ctxRef.current = null
  }

  /** Baixa, decodifica e inicia a faixa uma única vez, por mais toques que haja. */
  const loadSource = (ctx: AudioContext) => {
    sourceLoading.current ??= (async () => {
      const file = await fileRef.current!
      const buffer = await ctx.decodeAudioData(file.slice(0))
      if (ctxRef.current !== ctx) return
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.loop = true
      source.connect(gainRef.current!)
      source.start()
      sourceRef.current = source
    })()
    return sourceLoading.current
  }

  /** Espera o contexto de áudio ficar "running" (no máximo 1,5 s). */
  const waitRunning = (ctx: AudioContext) =>
    new Promise<void>((resolve, reject) => {
      if (ctx.state === 'running') return resolve()
      const timer = window.setTimeout(() => {
        ctx.removeEventListener('statechange', check)
        reject(new Error(`áudio bloqueado (${ctx.state})`))
      }, 1500)
      function check() {
        if (ctx.state !== 'running') return
        window.clearTimeout(timer)
        ctx.removeEventListener('statechange', check)
        resolve()
      }
      ctx.addEventListener('statechange', check)
    })

  const playWebAudio = useCallback(() => {
    // Tudo que exige o toque do usuário é chamado aqui, na hora, sem esperar nada.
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
    silentRef.current!.play().catch(() => {})
    ctx.resume().catch(() => {})

    // O fade começa quando o contexto estiver liberado E a faixa pronta.
    // Se o arquivo ainda está baixando, a música entra assim que ele chegar.
    const running = waitRunning(ctx)
    running
      .then(() => loadSource(ctx))
      .then(() => {
        if (mutedRef.current || ctxRef.current !== ctx) return
        setPlaying(true)
        rampGain(1, fadeSeconds)
      })
      .catch((error) => {
        if (String(error?.message).startsWith('áudio bloqueado')) return
        // Não deu para usar a Web Audio: o próximo toque usa o <audio> simples.
        setDebug(`webaudio falhou: ${error?.message ?? error}`)
        teardownWebAudio()
        engine.current = 'element'
      })
    return running
  }, [fadeSeconds])

  const stopWebAudio = useCallback(() => {
    const seconds = FADE_OUT_SECONDS
    rampGain(0, seconds)
    window.clearTimeout(pauseTimer.current)
    pauseTimer.current = window.setTimeout(() => {
      if (!mutedRef.current) return
      ctxRef.current?.suspend()
      silentRef.current?.pause()
      setPlaying(false)
    }, seconds * 1000)
  }, [])

  // ---------- Controle geral ----------

  const play = useCallback(() => {
    if (!audioRef.current) return Promise.reject(new Error('áudio ainda não carregou'))
    engine.current ??= !volumeControl && fileRef.current ? 'webaudio' : 'element'
    const run = engine.current === 'webaudio' ? playWebAudio() : playElement()
    return run.then(() => {
      started.current = true
      setDebug((d) => (d.startsWith('webaudio falhou') ? d : `motor: ${engine.current}`))
    })
  }, [playElement, playWebAudio, volumeControl])

  const stop = useCallback(() => {
    if (engine.current === 'webaudio') stopWebAudio()
    else if (engine.current === 'element') stopElement()
  }, [stopElement, stopWebAudio])

  /** Liga/desliga o som. */
  const setMuted = useCallback(
    (value: boolean) => {
      mutedRef.current = value
      setMutedState(value)
      if (value) stop()
      else play().catch(() => {})
    },
    [play, stop],
  )

  // Começa a tocar na primeira interação com a página.
  useEffect(() => {
    // Cada interação tenta de novo até o navegador liberar o som. play() pode ser
    // chamado várias vezes: a faixa só é criada uma vez, então não duplica.
    const unlock = () => {
      if (started.current || mutedRef.current || !audioRef.current) return
      play()
        .then(() => UNLOCK_EVENTS.forEach((e) => window.removeEventListener(e, unlock)))
        .catch(() => {
          // O navegador ainda não liberou o som; tenta de novo na próxima interação.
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
      } else if (!mutedRef.current) {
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
      teardownWebAudio()
    }
  }, [])

  return { muted, playing, setMuted, debug }
}
