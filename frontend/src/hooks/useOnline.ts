import { useEffect, useState } from 'react'
import { API_URL, visitorId } from '../services/likesApi'

/**
 * Quantas pessoas estão com o site aberto agora (null enquanto não sabe).
 * A API mantém uma conexão aberta com cada visitante e avisa quando o total
 * muda. Com a aba escondida a conexão fecha — só conta quem está vendo.
 */
export function useOnline(enabled: boolean) {
  const [count, setCount] = useState<number | null>(null)

  useEffect(() => {
    if (!enabled || !API_URL || typeof EventSource === 'undefined') return
    let source: EventSource | null = null
    const url = `${API_URL}/online?${new URLSearchParams({ visitor: visitorId() })}`

    const open = () => {
      if (source) return
      source = new EventSource(url)
      source.onmessage = (event) => {
        const n = Number(event.data)
        if (Number.isFinite(n)) setCount(n)
      }
      // Caiu: o EventSource tenta de novo sozinho, e o último número fica.
      // Só some se ele desistir (a API recusou a conexão).
      source.onerror = () => {
        if (source?.readyState === EventSource.CLOSED) setCount(null)
      }
    }
    const close = () => {
      source?.close()
      source = null
    }
    const onVisibility = () => (document.hidden ? close() : open())

    if (!document.hidden) open()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', close)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', close)
      close()
    }
  }, [enabled])

  return count
}
