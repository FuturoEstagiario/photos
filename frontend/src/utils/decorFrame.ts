// Ritmo dos enfeites (luz da foto, linha da música): no máximo ~60 desenhos por
// segundo no computador e ~30 no celular. Em monitor de 144/180 Hz eles
// redesenhavam a tela na taxa do monitor o tempo todo, com a foto parada, e a
// placa de vídeo ficava sem folga para o movimento das fotos.
const MIN_MS = window.matchMedia('(pointer: coarse)').matches ? 32 : 12

let frame = -1
let drawn = 0
let ok = false

/**
 * Este quadro é de desenhar enfeite? `now` é a hora que o requestAnimationFrame
 * entrega: igual para todos no mesmo quadro, então todos desenham juntos.
 */
export function decorFrame(now: number) {
  if (now !== frame) {
    frame = now
    ok = now - drawn >= MIN_MS
    if (ok) drawn = now
  }
  return ok
}
