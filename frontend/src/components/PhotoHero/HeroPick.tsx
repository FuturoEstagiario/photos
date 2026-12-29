import { useEffect, useRef, useState, type ReactNode } from 'react'

type Option<T> = { id: T; label: string }

type Props<T> = {
  /** Nome do que se escolhe (leitor de tela). */
  name: string
  icon: ReactNode
  options: Option<T>[]
  value: T
  onChange: (id: T) => void
  /** Título dentro do menu. */
  title?: string
  /** Fecha ao escolher (o de layout fica aberto, para ir experimentando). */
  closeOnPick?: boolean
}

/** Botão pequeno embaixo da foto que abre um menu de escolha única. */
export function HeroPick<T extends string | number>({
  name,
  icon,
  options,
  value,
  onChange,
  title,
  closeOnPick,
}: Props<T>) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const label = options.find((o) => o.id === value)?.label

  useEffect(() => {
    if (!open) return
    const close = (event: Event) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === 'Escape'
          : !ref.current?.contains(event.target as Node)
      )
        setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  return (
    <div className="hero__layoutpick" ref={ref}>
      <button
        type="button"
        className="hero__layoutpick-button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${name}: ${label}`}
        onClick={() => setOpen((o) => !o)}
      >
        {icon}
        {label}
      </button>
      {open && (
        <div className="hero__layoutpick-list" role="radiogroup" aria-label={name}>
          {title && (
            <span className="hero__layoutpick-title" aria-hidden>
              {title}
            </span>
          )}
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={o.id === value}
              className={o.id === value ? 'is-active' : ''}
              onClick={() => {
                onChange(o.id)
                if (closeOnPick) setOpen(false)
              }}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
