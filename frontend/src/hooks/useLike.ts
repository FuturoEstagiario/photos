import { useCallback, useSyncExternalStore } from 'react'
import { API_URL, getLikes, likePhoto, unlikePhoto, type PhotoLikes } from '../services/likesApi'

// ---------- Curtidas ----------
// Um "armazém" único para o site todo: carrega da API uma vez, e cada curtida
// muda a tela na hora (otimista) e é confirmada pela API em seguida. Se a API
// falhar, a tela volta ao que era. Sem API configurada, vale só neste aparelho.

type State = Record<string, { count?: number; liked: boolean }>

const LOCAL_KEY = (photoId: string) => `photos:like:${photoId}`
let state: State = {}
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((fn) => fn())
const set = (photoId: string, value: State[string]) => {
  state = { ...state, [photoId]: value }
  emit()
}

const readLocal = (photoId: string) => {
  try {
    return localStorage.getItem(LOCAL_KEY(photoId)) === '1'
  } catch {
    return false
  }
}
const writeLocal = (photoId: string, liked: boolean) => {
  try {
    if (liked) localStorage.setItem(LOCAL_KEY(photoId), '1')
    else localStorage.removeItem(LOCAL_KEY(photoId))
  } catch {
    // navegação privada: vale só nesta visita
  }
}

const apply = (result: PhotoLikes) =>
  set(result.photoId, { count: result.count, liked: result.liked })

let loaded = false
async function load() {
  if (loaded || !API_URL) return
  loaded = true
  try {
    const all = await getLikes()
    const next: State = {}
    for (const item of all) next[item.photoId] = { count: item.count, liked: item.liked }
    state = { ...state, ...next }
    emit()
    // Curtidas feitas antes da API existir (só no aparelho): manda para o banco uma vez.
    for (const key of Object.keys(localStorage)) {
      const photoId = key.startsWith('photos:like:') ? key.slice('photos:like:'.length) : null
      if (!photoId) continue
      localStorage.removeItem(key)
      if (!next[photoId]?.liked) likePhoto(photoId).then(apply, () => {})
    }
  } catch {
    loaded = false // tenta de novo na próxima vez
  }
}

const subscribe = (fn: () => void) => {
  listeners.add(fn)
  void load()
  return () => listeners.delete(fn)
}

async function change(photoId: string, liked: boolean) {
  const before = state[photoId] ?? { liked: readLocal(photoId) }
  if (before.liked === liked) return
  const count =
    before.count === undefined ? undefined : Math.max(0, before.count + (liked ? 1 : -1))
  set(photoId, { count, liked })
  if (!API_URL) {
    writeLocal(photoId, liked)
    return
  }
  try {
    apply(await (liked ? likePhoto(photoId) : unlikePhoto(photoId)))
  } catch {
    set(photoId, before) // não deu: desfaz na tela
  }
}

/** Curtida de uma foto: se este navegador curtiu e o total de curtidas (quando há API). */
export function useLike(photoId: string) {
  const entry = useSyncExternalStore(subscribe, () => state[photoId])
  const liked = entry?.liked ?? (API_URL ? false : readLocal(photoId))
  const count = entry?.count ?? (API_URL ? 0 : undefined)

  const like = useCallback(() => void change(photoId, true), [photoId])
  const toggle = useCallback(() => void change(photoId, !liked), [photoId, liked])

  return { liked, count, like, toggle }
}
