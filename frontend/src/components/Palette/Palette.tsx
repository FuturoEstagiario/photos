import { useEffect, useRef, useState, type CSSProperties } from 'react'
import './Palette.css'

type Props = {
  /** Cores em hexadecimal, da mais presente para a menos presente. */
  colors: string[]
}

/** Bolinhas com as cores principais da foto; tocar copia o código da cor. */
export function Palette({ colors }: Props) {
  const [copied, setCopied] = useState<string | null>(null)

  const copy = async (hex: string) => {
    try {
      await navigator.clipboard.writeText(hex)
    } catch {
      // Sem permissão de área de transferência: ainda mostra o código.
    }
    setCopied(hex)
    window.setTimeout(() => setCopied((c) => (c === hex ? null : c)), 1400)
  }

  // Trocou de foto: as bolinhas passam para as cores novas uma de cada vez, numa
  // onda da esquerda para a direita (a, b alternam para a animação recomeçar).
  const [wave, setWave] = useState<'a' | 'b' | null>(null)
  const key = colors.join()
  const lastKey = useRef(key)
  useEffect(() => {
    if (key === lastKey.current) return
    const first = lastKey.current === ''
    lastKey.current = key
    if (!first) setWave((w) => (w === 'a' ? 'b' : 'a'))
  }, [key])

  return (
    <div className={`palette ${wave ? `is-wave-${wave}` : ''}`}>
      {colors.map((hex, i) => (
        <button
          // por posição: a mesma bolinha muda de cor em vez de sumir e aparecer
          key={i}
          type="button"
          className="palette__swatch"
          style={{ background: hex, '--i': i } as CSSProperties}
          onClick={() => copy(hex)}
          aria-label={`Copiar cor ${hex}`}
          title={hex}
        />
      ))}
      <span className={`palette__toast ${copied ? 'is-visible' : ''}`} aria-live="polite">
        {copied ? `${copied} copiado` : ''}
      </span>
    </div>
  )
}
