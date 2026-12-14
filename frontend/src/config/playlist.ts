// Músicas da playlist do site. Cada item é o texto usado para achar a música na
// iTunes Search API (artista + nome costuma bastar). Para adicionar uma música,
// é só incluir uma linha.
export const PLAYLIST_SEARCH_TERMS = [
  'Matuê Crack com Mussilon',
  'Matuê Veigh Imagina esse Cenário',
  'Matuê Brandão85 Isso é Sério',
  'Matuê 1993',
]

/** Playlist completa no Apple Music. */
export const APPLE_MUSIC_PLAYLIST_URL =
  'https://music.apple.com/br/playlist/pl.u-yZyVEjLCdAZ1ode'

/** Player oficial da Apple (embed) com a mesma playlist. */
export const APPLE_MUSIC_EMBED_URL =
  'https://embed.music.apple.com/br/playlist/pl.u-yZyVEjLCdAZ1ode?l=en-GB'
