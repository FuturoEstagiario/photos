import { useCallback, useEffect, useRef, useState } from 'react'
import { MEDIA_URL, exifLine } from '../../services/gallery'
import {
  CuradoriaError,
  UploadError,
  deletePhoto,
  describePhoto,
  listPhotos,
  reorderPhotos,
  uploadPhoto,
  type GalleryPhoto,
} from './api'

type Props = {
  apiKey: string
  /** Chave errada ou servidor sem chave: volta para o login. */
  onAuthError: (status: number) => void
}

type Queued = {
  id: number
  name: string
  preview: string
  state: 'waiting' | 'sending' | 'done' | 'error'
  message?: string
  startedAt?: number
}

const media = (key: string) => `${MEDIA_URL}/${key}`

/**
 * Fotos enviadas pelo Bruno. A API lê os dados da câmera, gira a foto, tira o
 * GPS e gera as versões do site; o site recebe a lista nova em até ~30 s.
 */
export function PhotosPanel({ apiKey, onAuthError }: Props) {
  const [photos, setPhotos] = useState<GalleryPhoto[] | null>(null)
  const [error, setError] = useState('')
  const [queue, setQueueState] = useState<Queued[]>([])
  const queueRef = useRef<Queued[]>([])
  const setQueue = useCallback((change: (q: Queued[]) => Queued[]) => {
    queueRef.current = change(queueRef.current)
    setQueueState(queueRef.current)
  }, [])
  const [now, setNow] = useState(0) // relógio do "enviando… 12 s"
  const sending = useRef(false)
  const nextId = useRef(1)
  const files = useRef(new Map<number, File>())

  const fail = useCallback(
    (e: unknown, fallback: string) => {
      if (e instanceof CuradoriaError && (e.status === 401 || e.status === 503))
        onAuthError(e.status)
      else setError(e instanceof UploadError ? e.message : fallback)
    },
    [onAuthError],
  )

  const load = useCallback(async () => {
    setError('')
    try {
      setPhotos(await listPhotos(apiKey))
    } catch (e) {
      fail(e, 'Não deu para carregar. A API pode estar acordando: tente de novo em 1 minuto.')
    }
  }, [apiKey, fail])

  useEffect(() => {
    void load()
  }, [load])

  // ---------- envio, uma foto por vez ----------
  const pump = useCallback(async () => {
    if (sending.current) return
    sending.current = true
    try {
      for (;;) {
        const next = queueRef.current.find((item) => item.state === 'waiting')
        if (!next) break
        const update = (patch: Partial<Queued>) =>
          setQueue((q) => q.map((item) => (item.id === next.id ? { ...item, ...patch } : item)))
        update({ state: 'sending', startedAt: Date.now() })
        try {
          const photo = await uploadPhoto(apiKey, files.current.get(next.id)!)
          setPhotos((list) => [photo, ...(list ?? [])])
          update({ state: 'done' })
        } catch (e) {
          update({
            state: 'error',
            message:
              e instanceof UploadError
                ? e.message
                : e instanceof CuradoriaError && e.status === 413
                  ? 'Arquivo grande demais (máx. 40 MB).'
                  : 'Não deu para enviar.',
          })
          if (e instanceof CuradoriaError && e.status === 401) {
            onAuthError(401)
            break
          }
        } finally {
          files.current.delete(next.id)
        }
      }
    } finally {
      sending.current = false
    }
  }, [apiKey, onAuthError, setQueue])

  useEffect(() => {
    if (!queue.some((item) => item.state === 'sending')) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [queue])

  const pick = (list: FileList | null) => {
    if (!list?.length) return
    const added = [...list].map((file): Queued => {
      const id = nextId.current++
      files.current.set(id, file)
      return { id, name: file.name, preview: URL.createObjectURL(file), state: 'waiting' }
    })
    setQueue((q) => [...added, ...q])
    void pump()
  }

  const clearDone = () =>
    setQueue((q) =>
      q.filter((item) => {
        if (item.state === 'done') URL.revokeObjectURL(item.preview)
        return item.state !== 'done'
      }),
    )

  // ---------- editar ----------
  const save = async (photo: GalleryPhoto, caption: string, alt: string) => {
    try {
      const saved = await describePhoto(apiKey, photo.id, caption, alt)
      setPhotos((list) => list?.map((p) => (p.id === saved.id ? saved : p)) ?? null)
      return true
    } catch (e) {
      fail(e, 'Não deu para salvar. Tente de novo.')
      return false
    }
  }

  const move = async (index: number, delta: -1 | 1) => {
    if (!photos) return
    const target = index + delta
    if (target < 0 || target >= photos.length) return
    const reordered = [...photos]
    ;[reordered[index], reordered[target]] = [reordered[target], reordered[index]]
    setPhotos(reordered)
    try {
      await reorderPhotos(
        apiKey,
        reordered.map((p) => p.id),
      )
    } catch (e) {
      setPhotos(photos)
      fail(e, 'Não deu para mudar a ordem.')
    }
  }

  const remove = async (photo: GalleryPhoto) => {
    try {
      await deletePhoto(apiKey, photo.id)
      setPhotos((list) => list?.filter((p) => p.id !== photo.id) ?? null)
    } catch (e) {
      fail(e, 'Não deu para apagar.')
    }
  }

  return (
    <section className="photos-panel">
      <label className="photos-panel__drop">
        <input
          type="file"
          // só JPEG/PNG/WebP: no iPhone o Safari já converte HEIC para JPEG
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={(e) => {
            pick(e.target.files)
            e.target.value = ''
          }}
        />
        <strong>+ Enviar fotos</strong>
        <span>
          A câmera, a lente e a hora vêm do arquivo; o GPS vira o nome do bairro (se você não puser
          legenda) e não é guardado.
        </span>
      </label>

      {queue.length > 0 && (
        <ul className="photos-panel__queue">
          {queue.map((item) => (
            <li key={item.id} className={`is-${item.state}`}>
              <img
                src={item.preview}
                alt=""
                onError={(e) => (e.currentTarget.style.visibility = 'hidden')}
              />
              <span>{item.name}</span>
              <em>
                {item.state === 'waiting' && 'na fila'}
                {item.state === 'sending' &&
                  `enviando… ${Math.max(0, Math.round((now - (item.startedAt ?? now)) / 1000))} s`}
                {item.state === 'done' && 'pronta ✓'}
                {item.state === 'error' && item.message}
              </em>
            </li>
          ))}
          {queue.some((item) => item.state === 'done') && (
            <button type="button" className="photos-panel__clear" onClick={clearDone}>
              Limpar as prontas
            </button>
          )}
        </ul>
      )}

      {error && <p className="curadoria__error">{error}</p>}

      {photos === null && !error && <p className="curadoria__empty">Carregando…</p>}
      {photos?.length === 0 && (
        <p className="curadoria__empty">
          Nenhuma foto enviada ainda. As fotos do código continuam no site.
        </p>
      )}

      <ol className="photos-panel__list">
        {photos?.map((photo, i) => (
          <PhotoRow
            key={photo.id}
            photo={photo}
            first={i === 0}
            last={i === photos.length - 1}
            onSave={(caption, alt) => save(photo, caption, alt)}
            onMove={(delta) => void move(i, delta)}
            onDelete={() => void remove(photo)}
          />
        ))}
      </ol>
      {photos && photos.length > 0 && (
        <p className="photos-panel__note">
          No site, estas aparecem nesta ordem, antes das fotos que estão no código. Mudanças chegam
          ao site em até 30 segundos.
        </p>
      )}
    </section>
  )
}

function PhotoRow({
  photo,
  first,
  last,
  onSave,
  onMove,
  onDelete,
}: {
  photo: GalleryPhoto
  first: boolean
  last: boolean
  onSave: (caption: string, alt: string) => Promise<boolean>
  onMove: (delta: -1 | 1) => void
  onDelete: () => void
}) {
  const [caption, setCaption] = useState(photo.caption)
  const [alt, setAlt] = useState(photo.alt)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const changed = caption.trim() !== photo.caption || alt.trim() !== photo.alt

  useEffect(() => {
    if (!confirmDelete) return
    const timer = window.setTimeout(() => setConfirmDelete(false), 4000)
    return () => window.clearTimeout(timer)
  }, [confirmDelete])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!changed) return
    setSaving(true)
    await onSave(caption.trim(), alt.trim())
    setSaving(false)
  }

  return (
    <li className="photos-panel__item">
      <a href={media(photo.src)} target="_blank" rel="noreferrer" className="photos-panel__thumb">
        <img src={media(photo.wall)} alt="" width={90} height={120} loading="lazy" />
      </a>
      <form className="photos-panel__fields" onSubmit={submit}>
        <input
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Legenda (ex.: Praça do Japão)"
          aria-label="Legenda"
          maxLength={80}
        />
        <input
          value={alt}
          onChange={(e) => setAlt(e.target.value)}
          placeholder="Descrição para quem não vê a foto"
          aria-label="Descrição da foto"
          maxLength={300}
        />
        <p className="photos-panel__exif">
          {exifLine(photo.exif) || 'Sem dados da câmera'} · {photo.width}×{photo.height}
        </p>
        {changed && (
          <button type="submit" disabled={saving}>
            {saving ? 'Salvando…' : 'Salvar'}
          </button>
        )}
      </form>
      <div className="photos-panel__actions">
        <button type="button" onClick={() => onMove(-1)} disabled={first} aria-label="Subir">
          ↑
        </button>
        <button type="button" onClick={() => onMove(1)} disabled={last} aria-label="Descer">
          ↓
        </button>
        <button
          type="button"
          className={`photos-panel__delete ${confirmDelete ? 'is-confirm' : ''}`}
          onClick={() => (confirmDelete ? onDelete() : setConfirmDelete(true))}
        >
          {confirmDelete ? 'Apagar mesmo?' : 'Apagar'}
        </button>
      </div>
    </li>
  )
}
