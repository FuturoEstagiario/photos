import { useEffect, useState } from 'react'
import './Toast.css'

// Avisos rápidos no canto da tela ("Sugestão enviada!", "Música aprovada").
// Qualquer parte do site chama showToast(); o <Toaster/> mostra.

type ToastItem = { id: number; text: string; art?: string }
let items: ToastItem[] = []
let nextId = 1
const listeners = new Set<(list: ToastItem[]) => void>()

export function showToast(text: string, art?: string, ms = 3800) {
  const item = { id: nextId++, text, art }
  items = [...items, item]
  listeners.forEach((fn) => fn(items))
  window.setTimeout(() => {
    items = items.filter((t) => t.id !== item.id)
    listeners.forEach((fn) => fn(items))
  }, ms)
}

export function Toaster() {
  const [list, setList] = useState(items)
  useEffect(() => {
    listeners.add(setList)
    return () => {
      listeners.delete(setList)
    }
  }, [])
  return (
    <div className="toaster" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className="toaster__item">
          {t.art && <img src={t.art} alt="" width={36} height={36} />}
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  )
}
