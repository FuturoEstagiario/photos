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

export function jsonp<T>(url: string, timeoutMs = 8000): Promise<T> {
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

/** Normaliza para comparar: minúsculas, sem acentos e sem pontuação. */
const norm = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/**
 * Procura uma música pelo artista e título. Pede alguns resultados e escolhe o
 * que tem o título certo (sem "ao vivo", "remix" etc. quando possível) e algum
 * dos artistas; se nenhum bater, fica com o primeiro que tiver prévia.
 */
export async function findTrack(
  song: { artist: string; title: string },
  country = 'br',
): Promise<Track | null> {
  const term = `${song.artist} ${song.title}`
  const params = new URLSearchParams({ term, country, entity: 'song', limit: '10' })
  const data = await jsonp<{ results: Track[] }>(`https://itunes.apple.com/search?${params}`)
  const withPreview = data.results.filter((t) => t.previewUrl)
  const title = norm(song.title)
  const artists = song.artist.split(/,|&/).map(norm).filter(Boolean)
  const extra = /\b(live|ao vivo|remix|acoustic|acustico|instrumental|karaoke|sped up|slowed)\b/
  const matches = withPreview.filter((t) => {
    const name = norm(t.trackName)
    return name.startsWith(title) && artists.some((a) => norm(t.artistName).includes(a))
  })
  return matches.find((t) => !extra.test(norm(t.trackName))) ?? matches[0] ?? withPreview[0] ?? null
}

/** Busca várias músicas em paralelo; ignora as que não forem encontradas. */
export async function findTracks(
  songs: { artist: string; title: string }[],
  country = 'br',
): Promise<Track[]> {
  const results = await Promise.allSettled(songs.map((song) => findTrack(song, country)))
  return results.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []))
}
