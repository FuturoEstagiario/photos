// Ritmo dos enfeites (luz da foto, linha da música): ~30 desenhos por segundo,
// ou ~60 no computador enquanto a pessoa mexe o mouse. Em monitor de 144/180 Hz
// eles redesenhavam a tela na taxa do monitor o tempo todo, com a foto parada,
// e a placa de vídeo ficava sem folga para o movimento das fotos.
const pace = (minMs: number) => {
  let frame = -1
  let drawn = 0
  let ok = false
  // `now` é a hora que o requestAnimationFrame entrega: igual para todos no
  // mesmo quadro, então todos desenham juntos.
  return (now: number) => {
    if (now !== frame) {
      frame = now
      ok = now - drawn >= minMs
      if (ok) drawn = now
    }
    return ok
  }
}

/** Este quadro é de desenhar enfeite? */
export const decorFrame = pace(30)

/** O mesmo, no ritmo de quando a pessoa está mexendo o mouse. */
export const livelyFrame = pace(window.matchMedia('(pointer: coarse)').matches ? 30 : 12)
