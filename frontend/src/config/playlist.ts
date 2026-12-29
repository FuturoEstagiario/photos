// Músicas da playlist do site, buscadas na iTunes Search API (prévia de 30s).
// Cada música é "artista" + "título"; o site procura as duas coisas juntas e
// escolhe o resultado que bate com o título e o artista (evita cover/ao vivo).
// Para adicionar uma música, é só incluir uma linha.
export type PlaylistSong = { artist: string; title: string }

export const PLAYLIST: PlaylistSong[] = [
  { artist: 'Matuê', title: 'Crack com Mussilon' },
  { artist: 'Matuê', title: 'Imagina esse Cenário' },
  { artist: 'Matuê', title: 'Isso é Sério' },
  { artist: 'Matuê', title: '1993' },
  { artist: 'Daniel Caesar', title: 'Superpowers' },
  { artist: 'Daniel Caesar', title: 'Ocho Rios' },
  { artist: 'Daniel Caesar', title: 'Always' },
  { artist: 'Daniel Caesar', title: 'Pain Is Inevitable' },
  { artist: 'Bruno Mars', title: 'When I Was Your Man' },
  { artist: 'Bruno Mars', title: 'It Will Rain' },
  { artist: 'Bruno Mars', title: "That's What I Like" },
  { artist: 'Bruno Mars', title: 'Talking to the Moon' },
  // sugeridas pelos visitantes e aprovadas
  { artist: 'Drake', title: 'Shabang' },
  { artist: 'Michael Jackson', title: 'Chicago' },
]

/** Playlist completa no Apple Music. */
export const APPLE_MUSIC_PLAYLIST_URL = 'https://music.apple.com/br/playlist/pl.u-yZyVEjLCdAZ1ode'

/**
 * Playlist do Apple Music com as músicas sugeridas pelos visitantes que o Bruno
 * aprovou (ele adiciona as aprovadas nela pela página escondida). Vazio: o link
 * não aparece.
 */
export const SUGGESTED_PLAYLIST_URL = ''
