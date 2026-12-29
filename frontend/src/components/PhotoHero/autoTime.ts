// De quanto em quanto tempo a foto troca sozinha (escolha salva no navegador).

/** Segundos entre as fotos; 0 = só troca quando a pessoa mandar. */
export const AUTO_TIMES = [
  { id: 3, label: '3s' },
  { id: 5, label: '5s' },
  { id: 10, label: '10s' },
  { id: 20, label: '20s' },
  { id: 30, label: '30s' },
  { id: 60, label: '1 min' },
  { id: 0, label: 'Manual' },
]

const KEY = 'photos:tempo'

export function readAutoTime(): number {
  // quem pede menos movimento no aparelho começa no manual, mas pode escolher
  const standard = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 10
  try {
    const saved = localStorage.getItem(KEY)
    return AUTO_TIMES.find((t) => String(t.id) === saved)?.id ?? standard
  } catch {
    return standard
  }
}

export function saveAutoTime(seconds: number) {
  try {
    localStorage.setItem(KEY, String(seconds))
  } catch {
    // navegação privada: vale só nesta visita
  }
}
