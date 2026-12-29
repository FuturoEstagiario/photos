/** Teclas que não são "a pessoa quer entrar": atalhos do sistema, print, modificadoras. */
const IGNORED = new Set([
  'PrintScreen',
  'Meta',
  'OS',
  'Super',
  'Hyper',
  'Shift',
  'Control',
  'Alt',
  'AltGraph',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'Fn',
  'FnLock',
  'Tab',
  'Escape',
  'ContextMenu',
  'Unidentified',
])

/**
 * A tecla foi apertada para usar o site? Print (inclusive Win+Shift+S),
 * Alt+Tab, Ctrl+C, F5, Shift sozinho etc. não contam — antes, tirar um print
 * na abertura já começava a música.
 */
export function isIntentionalKey(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey) return false
  if (IGNORED.has(event.key)) return false
  return !/^F\d{1,2}$/.test(event.key)
}
