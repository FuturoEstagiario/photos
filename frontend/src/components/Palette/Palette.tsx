import { useState } from 'react'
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

  return (
    <div className="palette">
      {colors.map((hex) => (
        <button
          key={hex}
          type="button"
          className="palette__swatch"
          style={{ background: hex }}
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
