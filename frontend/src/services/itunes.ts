// Busca músicas na iTunes Search API (pública e gratuita, sem chave).
// Ela não envia cabeçalhos CORS, então usamos JSONP (a resposta chega como <script>).

export type Track = {
  trackName: string
  artistName: string
  /** Prévia de 30s em .m4a */
  previewUrl: string
  /** Link da música no Apple Music */
  trackViewUrl: string
  /** Capa 100x100 */
  artworkUrl100?: string
}

let counter = 0

function jsonp<T>(url: string, timeoutMs = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    const callbackName = `__itunes_cb_${Date.now()}_${counter++}`
    const script = document.createElement('script')
    const w = window as unknown as Record<string, unknown>

    const cleanup = () => {
      delete w[callbackName]
      script.remove()
      window.clearTimeout(timer)
    }
    const timer = window.setTimeout(() => {
      cleanup()
      reject(new Error('iTunes API: tempo esgotado'))
    }, timeoutMs)

    w[callbackName] = (data: T) => {
      cleanup()
      resolve(data)
    }
    script.onerror = () => {
      cleanup()
      reject(new Error('iTunes API: falha ao carregar'))
    }
    script.src = `${url}&callback=${callbackName}`
    document.head.appendChild(script)
  })
}

export async function findTrack(term: string, country = 'br'): Promise<Track | null> {
  const params = new URLSearchParams({ term, country, entity: 'song', limit: '1' })
  const data = await jsonp<{ results: Track[] }>(`https://itunes.apple.com/search?${params}`)
  const track = data.results[0]
  return track?.previewUrl ? track : null
}

/** Busca várias músicas em paralelo; ignora as que não forem encontradas. */
export async function findTracks(terms: string[], country = 'br'): Promise<Track[]> {
  const results = await Promise.allSettled(terms.map((term) => findTrack(term, country)))
  return results.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []))
}
