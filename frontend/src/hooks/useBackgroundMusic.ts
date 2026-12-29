import { useCallback, useEffect, useRef, useState } from 'react'
import type { Track } from '../services/itunes'
import { isIntentionalKey } from '../utils/keys'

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

/** Duração da transição entre uma música e outra (uma some enquanto a outra entra). */
const CROSSFADE_SECONDS = 3

type Engine = 'element' | 'webaudio'

type Options = {
  /** Duração do fade-in inicial em segundos. */
  fadeSeconds?: number
  /**
   * Volume da música de fundo (0 a 1), relativo ao volume do aparelho.
   * O ouvido percebe volume em escala logarítmica: 0,3 (≈ −10 dB) soa como
   * "metade do volume"; 0,5 soa quase igual ao máximo. (No modo <audio> do iPhone o navegador
   * ignora esse ajuste.)
   */
  volume?: number
}

/** Uma faixa tocando no motor Web Audio, com volume próprio para a transição. */
type Voice = {
  src: string
  source: AudioBufferSourceNode
  gain: GainNode
  /** ctx.currentTime em que a faixa começou (para saber quando está acabando) */
  startedAt: number
  duration: number
}

/**
 * O analisador mede depois do volume: com volume baixo (o padrão é 0,3 ≈
 * −10 dB) as reações à música quase sumiam. Compensa só o volume ESCOLHIDO
 * (`chosen`), não a subida da entrada nem o mudo: assim as reações sobem junto
 * com a música ao começar e somem junto ao mutar. `level` é o volume do
 * momento; quase zero (mudo): devolve false.
 */
function readLevels(
  analyser: AnalyserNode,
  data: Uint8Array<ArrayBuffer>,
  level: number,
  chosen: number,
) {
  if (level < 0.02) return false
  analyser.getByteFrequencyData(data)
  // o analisador mapeia −100…−30 dB em 0…255: cada dB vale 255/70
  const boost = ((-20 * Math.log10(Math.min(1, Math.max(0.05, chosen)))) / 70) * 255
  if (boost > 0.5)
    for (let i = 0; i < data.length; i++) if (data[i]) data[i] = Math.min(255, data[i] + boost)
  return true
}

/**
 * Player de música de fundo: sorteia uma faixa, começa na primeira interação
 * com a página com fade-in e, perto do fim, emenda outra com uma transição
 * suave (crossfade). Pular ou escolher uma música também faz a transição.
 *
 * Dois motores — escolhido UM na primeira vez que toca, e usado até o fim:
 * - 'webaudio' (padrão): os arquivos são baixados e tocados pela Web Audio
 *   API, cada faixa com seu GainNode, ligados num volume geral (mudo/fade-in).
 *   Um <audio> de silêncio toca junto para o iOS tratar o site como player de
 *   música — sem ele, fica mudo no silencioso. Se baixar/decodificar falhar,
 *   passa para 'element'.
 * - 'element' (reserva): dois <audio> que se alternam; volume via `audio.volume`
 *   (no iPhone o volume não muda, então a troca é seca).
 */
export function useBackgroundMusic(
  tracks: Track[] | null,
  { fadeSeconds = 4, volume = 0.3 }: Options = {},
) {
  const [volumeControl] = useState(canControlVolume)
  const [index, setIndex] = useState<number | null>(null)
  const [muted, setMutedState] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [debug, setDebug] = useState('')

  const engine = useRef<Engine | null>(null)
  const started = useRef(false)
  // A entrada lenta (fadeSeconds) acontece uma vez só. Não dá para usar `started`:
  // o primeiro toque dispara vários eventos (pointerdown, touchend, click) e o
  // primeiro a terminar marca `started` antes de a rampa de entrada ser marcada.
  const fadedIn = useRef(false)
  const mutedRef = useRef(false)
  const tracksRef = useRef<Track[] | null>(null)
  const indexRef = useRef<number | null>(null)
  const token = useRef(0) // invalida trocas antigas quando o usuário troca rápido
  const advancing = useRef(false) // evita disparar a próxima duas vezes
  const nextRef = useRef<() => void>(() => {})

  // Motor 'element'
  const elements = useRef<HTMLAudioElement[]>([])
  const currentEl = useRef<HTMLAudioElement | null>(null)
  const fades = useRef(new Map<HTMLAudioElement, number>())

  // Motor 'webaudio'
  const ctxRef = useRef<AudioContext | null>(null)
  const masterRef = useRef<GainNode | null>(null)
  // volume escolhido (para as reações à música compensarem só ele)
  const volumeRef = useRef(volume)
  useEffect(() => {
    volumeRef.current = volume
  }, [volume])
  const analyserRef = useRef<AnalyserNode | null>(null)
  const freqData = useRef<Uint8Array<ArrayBuffer> | null>(null)
  const voiceRef = useRef<Voice | null>(null)
  const silentRef = useRef<HTMLAudioElement | null>(null)
  const files = useRef(new Map<string, Promise<ArrayBuffer>>())
  const buffers = useRef(new Map<string, Promise<AudioBuffer>>())
  const pauseTimer = useRef<number | undefined>(undefined)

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

  // Já baixa a faixa atual, para tocar pela Web Audio assim que houver um toque.
  useEffect(() => {
    if (index === null || !tracks?.[index]) return
    fetchFile(tracks[index].previewUrl)
  }, [fetchFile, index, tracks])

  /** Sorteia e toca a próxima — chamado quando a faixa atual está acabando. */
  const advance = () => {
    if (advancing.current || mutedRef.current) return
    advancing.current = true
    nextRef.current()
  }

  // ---------- Motor 'element' ----------

  const fadeEl = useCallback(
    (
      audio: HTMLAudioElement,
      value: number,
      seconds: number,
      onDone?: () => void,
      curve = false,
    ) => {
      window.cancelAnimationFrame(fades.current.get(audio) ?? 0)
      if (!volumeControl) {
        onDone?.()
        return
      }
      const from = audio.volume
      const startAt = performance.now()
      const step = (now: number) => {
        const linear = Math.min(1, (now - startAt) / (seconds * 1000))
        // curva (t²) na entrada da música, como no motor Web Audio
        const t = curve ? linear * linear : linear
        audio.volume = Math.min(1, Math.max(0, from + (value - from) * t))
        if (t < 1) fades.current.set(audio, window.requestAnimationFrame(step))
        else onDone?.()
      }
      fades.current.set(audio, window.requestAnimationFrame(step))
    },
    [volumeControl],
  )

  const getElements = () => {
    if (!elements.current.length) {
      // No computador usamos dois <audio> para uma música entrar enquanto a
      // outra sai. Sem controle de volume (iPhone sem Web Audio), basta um.
      elements.current = Array.from({ length: volumeControl ? 2 : 1 }, () => {
        const audio = new Audio()
        audio.preload = 'auto'
        audio.addEventListener('playing', () => {
          if (audio === currentEl.current) setPlaying(true)
        })
        audio.addEventListener('pause', () => {
          if (audio === currentEl.current) setPlaying(false)
        })
        audio.addEventListener('timeupdate', () => {
          if (audio !== currentEl.current || !volumeControl) return
          if (audio.duration - audio.currentTime <= CROSSFADE_SECONDS) advance()
        })
        audio.addEventListener('ended', () => {
          if (audio === currentEl.current) advance()
        })
        return audio
      })
    }
    return elements.current
  }

  const playElement = useCallback(
    (src: string) => {
      const els = getElements()
      const current = currentEl.current
      const sameTrack = current && current.dataset.src === src

      if (sameTrack) {
        // Saindo do mudo: continua a mesma música.
        return current.play().then(() => fadeEl(current, volume, fadeSeconds))
      }

      // Troca: a nova entra no outro <audio> enquanto a atual sai.
      const next = els.length > 1 ? els.find((el) => el !== current)! : els[0]
      next.src = src
      next.dataset.src = src
      if (volumeControl) next.volume = 0
      currentEl.current = next
      advancing.current = false
      return next.play().then(() => {
        if (current && current !== next && !current.paused) {
          fadeEl(current, 0, CROSSFADE_SECONDS, () => current.pause())
          fadeEl(next, volume, CROSSFADE_SECONDS)
        } else {
          const entering = !fadedIn.current
          fadedIn.current = true
          fadeEl(next, volume, entering ? fadeSeconds : CROSSFADE_SECONDS, undefined, entering)
        }
      })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fadeEl, fadeSeconds, volume, volumeControl],
  )

  const stopElement = useCallback(() => {
    for (const audio of elements.current) {
      fadeEl(audio, 0, FADE_OUT_SECONDS, () => {
        if (mutedRef.current || audio !== currentEl.current) audio.pause()
      })
    }
  }, [fadeEl])

  // ---------- Motor 'webaudio' ----------

  const ramp = (param: AudioParam, value: number, seconds: number) => {
    const ctx = ctxRef.current
    if (!ctx) return
    const now = ctx.currentTime
    param.cancelScheduledValues(now)
    param.setValueAtTime(param.value, now)
    param.linearRampToValueAtTime(value, now + seconds)
  }

  /**
   * Entrada da música: sai do silêncio numa curva (volume × t²) em vez de reta.
   * Numa reta o ouvido já percebe quase tudo no primeiro segundo (a 1 s de 6 já
   * está a −16 dB do final); na curva o som cresce por igual até o fim. Feita de
   * pequenas retas para que mexer no volume no meio possa cancelar o resto.
   */
  const rampIn = (param: AudioParam, value: number, seconds: number) => {
    const ctx = ctxRef.current
    if (!ctx) return
    const now = ctx.currentTime
    param.cancelScheduledValues(now)
    param.setValueAtTime(0, now)
    const parts = 24
    for (let i = 1; i <= parts; i++) {
      const t = i / parts
      param.linearRampToValueAtTime(value * t * t, now + seconds * t)
    }
  }

  const teardownWebAudio = () => {
    silentRef.current?.pause()
    silentRef.current = null
    voiceRef.current = null
    masterRef.current = null
    analyserRef.current = null
    ctxRef.current?.close()
    ctxRef.current = null
    buffers.current.clear()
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
        const master = ctx.createGain()
        master.gain.value = 0
        // O analisador fica depois do volume geral: no mudo, a foto para de pulsar.
        const analyser = ctx.createAnalyser()
        // 2048 pontos dão resolução de ~22 Hz: dá para isolar o bumbo e o 808
        // (40–160 Hz). Pouca suavização para não "borrar" as batidas.
        analyser.fftSize = 2048
        analyser.smoothingTimeConstant = 0.3
        master.connect(analyser)
        analyser.connect(ctx.destination)
        analyserRef.current = analyser
        freqData.current = new Uint8Array(analyser.frequencyBinCount)
        ctxRef.current = ctx
        masterRef.current = master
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
          const old = voiceRef.current
          if (old?.src === src) return // saindo do mudo: continua a mesma
          const buffer = await getBuffer(ctx, src)
          if (myToken !== token.current || ctxRef.current !== ctx) return

          const gain = ctx.createGain()
          gain.connect(masterRef.current!)
          const source = ctx.createBufferSource()
          source.buffer = buffer
          source.connect(gain)
          source.start()
          voiceRef.current = {
            src,
            source,
            gain,
            startedAt: ctx.currentTime,
            duration: buffer.duration,
          }
          advancing.current = false

          if (old) {
            // Transição: a nova sobe enquanto a antiga desce.
            gain.gain.value = 0
            ramp(gain.gain, 1, CROSSFADE_SECONDS)
            ramp(old.gain.gain, 0, CROSSFADE_SECONDS)
            old.source.stop(ctx.currentTime + CROSSFADE_SECONDS + 0.1)
          } else {
            gain.gain.value = 1
          }
        })
        .then(() => {
          if (myToken !== token.current || mutedRef.current || ctxRef.current !== ctx) return
          setPlaying(true)
          if (fadedIn.current) ramp(masterRef.current!.gain, volume, 1)
          else rampIn(masterRef.current!.gain, volume, fadeSeconds)
          fadedIn.current = true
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
    [fadeSeconds, volume],
  )

  // Perto do fim da faixa, emenda a próxima. (ctx.currentTime para no mudo, então
  // a contagem também para.)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const ctx = ctxRef.current
      const voice = voiceRef.current
      if (!ctx || !voice || ctx.state !== 'running') return
      const remaining = voice.duration - (ctx.currentTime - voice.startedAt)
      if (remaining <= CROSSFADE_SECONDS) advance()
    }, 250)
    return () => window.clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const stopWebAudio = useCallback(() => {
    if (masterRef.current) ramp(masterRef.current.gain, 0, FADE_OUT_SECONDS)
    window.clearTimeout(pauseTimer.current)
    pauseTimer.current = window.setTimeout(() => {
      if (!mutedRef.current) return
      ctxRef.current?.suspend()
      silentRef.current?.pause()
      setPlaying(false)
    }, FADE_OUT_SECONDS * 1000)
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      // Web Audio sempre que o arquivo pôde ser baixado (permite fade, transição e
      // ler a batida); senão, <audio> simples.
      engine.current ??= files.current.has(src) ? 'webaudio' : 'element'
      const run = engine.current === 'webaudio' ? playWebAudio(src) : playElement(src)
      return run.then(() => {
        started.current = true
        setDebug((d) => (d.startsWith('webaudio falhou') ? d : `motor: ${engine.current}`))
      })
    },
    [playElement, playWebAudio],
  )

  const stop = useCallback(() => {
    token.current++
    if (engine.current === 'webaudio') stopWebAudio()
    else if (engine.current === 'element') stopElement()
  }, [stopElement, stopWebAudio])

  /** Escolhe uma faixa: troca (com transição), tira do mudo e toca. */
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
    nextRef.current = next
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

  // Volume mudou (controle deslizante): aplica na hora, com uma rampa curta.
  useEffect(() => {
    if (!started.current || mutedRef.current) return
    if (engine.current === 'webaudio' && masterRef.current) {
      ramp(masterRef.current.gain, volume, 0.12)
    } else if (engine.current === 'element' && volumeControl && currentEl.current) {
      currentEl.current.volume = Math.min(1, Math.max(0, volume))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [volume])

  // Começa a tocar na primeira interação com a página. Cada interação tenta de
  // novo até o navegador liberar o som; a faixa só é criada uma vez.
  useEffect(() => {
    const unlock = (event: Event) => {
      if (started.current || mutedRef.current) return
      if (event instanceof KeyboardEvent && !isIntentionalKey(event)) return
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
        } else elements.current.forEach((el) => el.pause())
      } else if (!mutedRef.current) {
        if (ctx) {
          ctx.resume()
          silentRef.current?.play().catch(() => {})
        } else currentEl.current?.play().catch(() => {})
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  // Libera recursos ao sair da página.
  useEffect(() => {
    const fadeFrames = fades.current
    return () => {
      fadeFrames.forEach((frame) => window.cancelAnimationFrame(frame))
      window.clearTimeout(pauseTimer.current)
      elements.current.forEach((el) => el.pause())
      teardownWebAudio()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---------- Posição na faixa (barra de progresso do player) ----------

  /** Onde a faixa atual está agora e quanto ela dura (segundos). */
  const getProgress = useCallback(() => {
    const ctx = ctxRef.current
    const voice = voiceRef.current
    if (engine.current === 'webaudio' && ctx && voice) {
      const position = Math.min(voice.duration, Math.max(0, ctx.currentTime - voice.startedAt))
      return { position, duration: voice.duration }
    }
    const el = currentEl.current
    if (el && Number.isFinite(el.duration))
      return { position: el.currentTime, duration: el.duration }
    return { position: 0, duration: 0 }
  }, [])

  /** Pula para um ponto da faixa atual (segundos). */
  const seek = useCallback((seconds: number) => {
    const ctx = ctxRef.current
    const voice = voiceRef.current
    if (engine.current === 'webaudio' && ctx && voice) {
      const offset = Math.min(Math.max(0, seconds), Math.max(0, voice.duration - 0.05))
      // Uma fonte de áudio não volta no tempo: cria outra começando do ponto
      // escolhido e para a antiga. O volume desce e sobe bem rápido em volta da
      // troca, senão o corte seco dá um estalo.
      const DIP = 0.03
      const now = ctx.currentTime
      const at = now + DIP
      const gain = voice.gain.gain
      const level = gain.value
      gain.cancelScheduledValues(now)
      gain.setValueAtTime(level, now)
      gain.linearRampToValueAtTime(0, at)
      gain.linearRampToValueAtTime(level, at + 0.08)
      const source = ctx.createBufferSource()
      source.buffer = voice.source.buffer
      source.connect(voice.gain)
      source.start(at, offset)
      try {
        voice.source.stop(at)
      } catch {
        // já tinha parado
      }
      voice.source = source
      voice.startedAt = at - offset
      advancing.current = false
      return
    }
    const el = currentEl.current
    if (el && Number.isFinite(el.duration))
      el.currentTime = Math.min(Math.max(0, seconds), el.duration)
  }, [])

  // Histórico para o botão "anterior".
  const history = useRef<number[]>([])
  useEffect(() => {
    if (index === null) return
    const h = history.current
    if (h[h.length - 1] !== index) h.push(index)
    if (h.length > 50) h.shift()
  }, [index])

  /** Anterior: volta ao começo da faixa; se já está no começo, vai para a anterior. */
  const previous = useCallback(() => {
    if (getProgress().position > 3) {
      seek(0)
      return
    }
    const h = history.current
    if (h.length < 2) {
      seek(0)
      return
    }
    h.pop() // a atual
    const prev = h.pop()!
    select(prev)
  }, [getProgress, seek, select])

  const current = tracks && index !== null ? (tracks[index] ?? null) : null

  const pulse = useRef({ previous: 0, risePeak: 0.01, energyPeak: 0.05 })
  const pulseOut = useRef({ energy: 0, beat: 0 })

  /**
   * Leitura dos graves da música agora, para animar a tela no ritmo dela:
   * - energy (0–1): quanto grave está soando (40–160 Hz: bumbo, 808).
   * - beat (0–1): quanto o grave SUBIU desde o último quadro — é isso que marca
   *   uma batida, mesmo em música com grave contínuo.
   * Os dois são divididos pelo maior valor recente, para funcionar igual em
   * música alta ou baixa. No motor <audio> simples, ambos ficam em 0.
   * (Devolve sempre o mesmo objeto, para não criar lixo a cada quadro.)
   */
  const getMusicPulse = useCallback(() => {
    const out = pulseOut.current
    const analyser = analyserRef.current
    const data = freqData.current
    const ctx = ctxRef.current
    if (
      !analyser ||
      !data ||
      !ctx ||
      ctx.state !== 'running' ||
      !readLevels(analyser, data, masterRef.current?.gain.value ?? 1, volumeRef.current)
    ) {
      out.energy = 0
      out.beat = 0
      return out
    }
    const binHz = ctx.sampleRate / analyser.fftSize
    const from = Math.max(1, Math.round(40 / binHz))
    const to = Math.round(160 / binHz)
    let sum = 0
    for (let i = from; i <= to; i++) sum += data[i]
    const energy = sum / ((to - from + 1) * 255)

    const state = pulse.current
    const rise = Math.max(0, energy - state.previous)
    state.previous = energy
    state.risePeak = Math.max(rise, state.risePeak * 0.997, 0.01)
    state.energyPeak = Math.max(energy, state.energyPeak * 0.999, 0.05)
    // Energia e batida são relativas ao maior som recente — no começo isso
    // faria a música ainda baixinha da entrada já contar como 100%. Então
    // acompanham quanto do volume escolhido já chegou: sobem junto com a
    // entrada (e descem junto ao mutar).
    const level = masterRef.current?.gain.value ?? 1
    const fade = Math.min(1, level / Math.max(0.05, volumeRef.current))
    out.energy = Math.min(1, energy / state.energyPeak) * fade
    out.beat = Math.min(1, rise / state.risePeak) * fade
    return out
  }, [])

  /**
   * Espectro da música em `out.length` faixas (0 a 1), espaçadas como o ouvido
   * percebe (mais detalhe nos graves). Devolve false se não houver som.
   */
  const getSpectrum = useCallback((out: Float32Array) => {
    const analyser = analyserRef.current
    const data = freqData.current
    const ctx = ctxRef.current
    if (
      !analyser ||
      !data ||
      !ctx ||
      ctx.state !== 'running' ||
      !readLevels(analyser, data, masterRef.current?.gain.value ?? 1, volumeRef.current)
    ) {
      out.fill(0)
      return false
    }
    // Mesma regra do pulso: a linha cresce junto com a entrada da música (o
    // analisador mede em dB, então sem isso ela chegava quase cheia no 1º segundo).
    const fade = Math.min(
      1,
      (masterRef.current?.gain.value ?? 1) / Math.max(0.05, volumeRef.current),
    )
    const binHz = ctx.sampleRate / analyser.fftSize
    const minHz = 40
    const maxHz = 12000
    for (let k = 0; k < out.length; k++) {
      const f0 = minHz * Math.pow(maxHz / minHz, k / out.length)
      const f1 = minHz * Math.pow(maxHz / minHz, (k + 1) / out.length)
      const b0 = Math.max(1, Math.floor(f0 / binHz))
      const b1 = Math.max(b0, Math.min(data.length - 1, Math.ceil(f1 / binHz)))
      let max = 0
      for (let b = b0; b <= b1; b++) max = Math.max(max, data[b])
      out[k] = (max / 255) * fade
    }
    return true
  }, [])

  return {
    current,
    index,
    playing,
    muted,
    setMuted,
    select,
    next,
    previous,
    getProgress,
    seek,
    debug,
    getMusicPulse,
    getSpectrum,
  }
}
