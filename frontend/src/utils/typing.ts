/**
 * A pessoa está digitando num campo (busca, formulário)? Aí os atalhos de
 * teclado do site (espaço, M, N, L, F, Z, setas) ficam desligados.
 */
export function isTyping(event: KeyboardEvent) {
  const el = event.target as HTMLElement | null
  if (!el) return false
  return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)
}
