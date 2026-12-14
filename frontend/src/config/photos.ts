// Fotos do site, na ordem em que aparecem. Para adicionar uma foto: coloque o
// arquivo em public/photos (sem metadados/GPS) e inclua um item aqui.
export type Photo = {
  id: string
  src: string
  /** Miniatura pequena, para a fileira de prévias. */
  thumb: string
  alt: string
  width: number
  height: number
  caption: string
  /** Ficha técnica (por enquanto, dados de exemplo). */
  meta: string
}

export const PHOTOS: Photo[] = [
  {
    id: 'parque',
    src: '/photos/parque.webp',
    thumb: '/photos/thumbs/parque.webp',
    alt: 'Árvores fazendo sombra sobre a grama da Praça do Japão, com prédios ao fundo',
    width: 1179,
    height: 1562,
    caption: 'Praça do Japão',
    meta: 'iPhone · 24mm · f/1.8 · 1/500s · dez 2026',
  },
  {
    id: 'pavilhao',
    src: '/photos/pavilhao.webp',
    thumb: '/photos/thumbs/pavilhao.webp',
    alt: 'Pavilhão japonês entre árvores e um lago na Praça do Japão, com prédios altos ao fundo',
    width: 1200,
    height: 1600,
    caption: 'Praça do Japão',
    meta: 'iPhone · 13mm · f/2.4 · dez 2026',
  },
  {
    id: 'casa-de-cha',
    src: '/photos/casa-de-cha.webp',
    thumb: '/photos/thumbs/casa-de-cha.webp',
    alt: 'Casa de madeira em estilo japonês ao lado de um calçamento de pedras, sob céu azul',
    width: 1200,
    height: 1600,
    caption: 'Praça do Japão',
    meta: 'iPhone · 13mm · f/2.4 · dez 2026',
  },
]
