import { useCallback, useEffect, useRef, useState } from 'react'
import type { Track } from '../services/itunes'

// Eventos em que tentamos começar a música. Toque (ao soltar o dedo), clique e
// tecla liberam o som em todos os navegadores. Rolagem (scroll/wheel) só libera
// em alguns: no iPhone o WebKit recusa, a tentativa falha em silêncio e a música
// começa no próximo toque.
const UNLOCK_EVENTS = ['pointerdown', 'touchend', 'click', 'keydown', 'wheel', 'scroll'] as const

const FADE_OUT_SECONDS = 0.6

/**
 * No iPhone/iPad o navegador ignora `audio.volume` (quem manda é o botão do
 * aparelho), mesmo quando o valor parece mudar. Lá o fade é feito pela Web Audio
 * API. Vale para Safari e Chrome, que no iOS usam o mesmo motor.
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

/** Índice aleatório entre 0 e length-1, diferente de `except` quando possível. */
const randomIndex = (length: number, except: number | null = null) => {
  if (length <= 1) return 0
  let i: number
  do i = Math.floor(Math.random() * length)
  while (i === except)
  return i
}

type Engine = 'element' | 'webaudio'

type Options = {
  /** Duração do fade-in em segundos. */
  fadeSeconds?: number
}

/**
 * Player de música de fundo: escolhe uma faixa aleatória, começa na primeira
 * interação com a página com fade-in e, quando a faixa acaba, sorteia outra.
 *
 * Dois motores — escolhido UM na primeira vez que toca, e usado até o fim:
 * - 'element' (computador/Android): um <audio>, fade via `audio.volume`.
 * - 'webaudio' (iPhone/iPad): os arquivos são baixados e tocados pela Web Audio
 *   API, com o fade num GainNode. Um <audio> de silêncio toca junto para o iOS
 *   tratar o site como player de música — sem ele, fica mudo no silencioso.
 *   Se baixar/decodificar falhar, passa para 'element' (sem fade).
 */
export function useBackgroundMusic(tracks: Track[] | null, { fadeSeconds = 4 }: Options = {}) {
  const [volumeControl] = useState(canControlVolume)
  const [index, setIndex] = useState<number | null>(null)
  const [muted, setMutedState] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [debug, setDebug] = useState('')

  const engine = useRef<Engine | null>(null)
  const started = useRef(false)
  const mutedRef = useRef(false)
  const tracksRef = useRef<Track[] | null>(null)
  const indexRef = useRef<number | null>(null)
  const loadedSrc = useRef<string | null>(null) // faixa atualmente carregada no motor
  const token = useRef(0) // invalida trocas antigas quando o usuário troca rápido

  // Motor 'element'
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const fadeFrame = useRef<number | undefined>(undefined)

  // Motor 'webaudio'
  const ctxRef = useRef<AudioContext | null>(null)
  const gainRef = useRef<GainNode | null>(null)
  const sourceRef = useRef<AudioBufferSourceNode | null>(null)
  const silentRef = useRef<HTMLAudioElement | null>(null)
  const files = useRef(new Map<string, Promise<ArrayBuffer>>())
  const buffers = useRef(new Map<string, Promise<AudioBuffer>>())
  const pauseTimer = useRef<number | undefined>(undefined)

  const nextRef = useRef<() => void>(() => {})

  // Sorteia a primeira faixa quando a lista chega.
  useEffect(() => {
    tracksRef.current = tracks
    if (tracks?.length && indexRef.current === null) {
      const first = randomIndex(tracks.length)
      indexRef.current = first
      setIndex(first)
    }
  }, [tracks])

  const fetchFile = useCallback((src: string) => {
    let file = files.current.get(src)
    if (!file) {
      file = fetch(src, { mode: 'cors' }).then((r) =>
        r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`)),
      )
      file.catch(() => {})
      files.current.set(src, file)
    }
    return file
  }, [])

  // No iPhone, já baixa a primeira faixa para tocar assim que houver um toque.
  useEffect(() => {
    if (volumeControl || index === null || !tracks?.[index]) return
    fetchFile(tracks[index].previewUrl)
  }, [fetchFile, index, tracks, volumeControl])

  // ---------- Motor 'element' ----------

  const getAudio = () => {
    if (!audioRef.current) {
      const audio = new Audio()
      audio.preload = 'auto'
      audio.addEventListener('playing', () => setPlaying(true))
      audio.addEventListener('pause', () => setPlaying(false))
      audio.addEventListener('ended', () => nextRef.current())
      audioRef.current = audio
    }
    return audioRef.current
  }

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

  const playElement = useCallback(
    (src: string) => {
      const audio = getAudio()
      const begin = () => {
        if (loadedSrc.current !== src) {
          audio.src = src
          loadedSrc.current = src
          if (volumeControl) audio.volume = 0
        }
        return audio.play().then(() => fadeElement(1, fadeSeconds))
      }
      // Trocando de faixa com algo tocando: abaixa a atual antes.
      if (loadedSrc.current && loadedSrc.current !== src && !audio.paused && volumeControl) {
        return new Promise<void>((resolve, reject) =>
          fadeElement(0, FADE_OUT_SECONDS, () => begin().then(resolve, reject)),
        )
      }
      return begin()
    },
    [fadeElement, fadeSeconds, volumeControl],
  )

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
    gainRef.current = null
    ctxRef.current?.close()
    ctxRef.current = null
    buffers.current.clear()
    loadedSrc.current = null
  }

  const getBuffer = (ctx: AudioContext, src: string) => {
    let buffer = buffers.current.get(src)
    if (!buffer) {
      buffer = fetchFile(src).then((file) => ctx.decodeAudioData(file.slice(0)))
      buffer.catch(() => buffers.current.delete(src))
      buffers.current.set(src, buffer)
    }
    return buffer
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

  const playWebAudio = useCallback(
    (src: string) => {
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

      const myToken = ++token.current
      const running = waitRunning(ctx)
      running
        .then(async () => {
          // Mesma faixa (ex.: saindo do mudo): só volta o volume.
          if (loadedSrc.current === src && sourceRef.current) return
          const buffer = await getBuffer(ctx, src)
          if (myToken !== token.current || ctxRef.current !== ctx) return
          const old = sourceRef.current
          if (old) {
            rampGain(0, FADE_OUT_SECONDS)
            await new Promise((r) => window.setTimeout(r, FADE_OUT_SECONDS * 1000))
            if (myToken !== token.current) return
            old.onended = null
            old.stop()
          }
          const source = ctx.createBufferSource()
          source.buffer = buffer
          source.connect(gainRef.current!)
          source.onended = () => {
            if (sourceRef.current === source) nextRef.current()
          }
          source.start()
          sourceRef.current = source
          loadedSrc.current = src
        })
        .then(() => {
          if (myToken !== token.current || mutedRef.current || ctxRef.current !== ctx) return
          setPlaying(true)
          rampGain(1, fadeSeconds)
        })
        .catch((error) => {
          if (String(error?.message).startsWith('áudio bloqueado')) return
          // Não deu para usar a Web Audio: o próximo toque usa o <audio>.
          setDebug(`webaudio falhou: ${error?.message ?? error}`)
          teardownWebAudio()
          engine.current = 'element'
        })
      return running
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fadeSeconds],
  )

  const stopWebAudio = useCallback(() => {
    rampGain(0, FADE_OUT_SECONDS)
    window.clearTimeout(pauseTimer.current)
    pauseTimer.current = window.setTimeout(() => {
      if (!mutedRef.current) return
      ctxRef.current?.suspend()
      silentRef.current?.pause()
      setPlaying(false)
    }, FADE_OUT_SECONDS * 1000)
  }, [])

  // ---------- Controle geral ----------

  /** Toca a faixa `i` (ou a atual). Precisa ser chamado dentro de um toque/clique. */
  const playTrack = useCallback(
    (i: number | null = indexRef.current) => {
      const list = tracksRef.current
      if (!list?.length || i === null || !list[i]) {
        return Promise.reject(new Error('músicas ainda não carregaram'))
      }
      const src = list[i].previewUrl
      engine.current ??= !volumeControl && files.current.has(src) ? 'webaudio' : 'element'
      const run = engine.current === 'webaudio' ? playWebAudio(src) : playElement(src)
      return run.then(() => {
        started.current = true
        setDebug((d) => (d.startsWith('webaudio falhou') ? d : `motor: ${engine.current}`))
      })
    },
    [playElement, playWebAudio, volumeControl],
  )

  const stop = useCallback(() => {
    token.current++
    if (engine.current === 'webaudio') stopWebAudio()
    else if (engine.current === 'element') stopElement()
  }, [stopElement, stopWebAudio])

  /** Escolhe uma faixa: troca, tira do mudo e toca. */
  const select = useCallback(
    (i: number) => {
      indexRef.current = i
      setIndex(i)
      mutedRef.current = false
      setMutedState(false)
      playTrack(i).catch(() => {})
    },
    [playTrack],
  )

  /** Pula para outra faixa aleatória. */
  const next = useCallback(() => {
    const list = tracksRef.current
    if (!list?.length) return
    select(randomIndex(list.length, indexRef.current))
  }, [select])

  useEffect(() => {
    nextRef.current = () => {
      if (!mutedRef.current) next()
    }
  }, [next])

  /** Liga/desliga o som. */
  const setMuted = useCallback(
    (value: boolean) => {
      mutedRef.current = value
      setMutedState(value)
      if (value) stop()
      else playTrack().catch(() => {})
    },
    [playTrack, stop],
  )

  // Começa a tocar na primeira interação com a página. Cada interação tenta de
  // novo até o navegador liberar o som; a faixa só é criada uma vez.
  useEffect(() => {
    const unlock = () => {
      if (started.current || mutedRef.current) return
      playTrack()
        .then(() => UNLOCK_EVENTS.forEach((e) => window.removeEventListener(e, unlock)))
        .catch(() => {
          // Ainda não liberou (ou ainda carregando); tenta na próxima interação.
        })
    }
    UNLOCK_EVENTS.forEach((e) => window.addEventListener(e, unlock, { passive: true }))
    return () => UNLOCK_EVENTS.forEach((e) => window.removeEventListener(e, unlock))
  }, [playTrack])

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
      audioRef.current?.pause()
      teardownWebAudio()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const current = tracks && index !== null ? (tracks[index] ?? null) : null

  return { current, index, playing, muted, setMuted, select, next, debug }
}
