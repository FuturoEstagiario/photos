// Fotos de reserva: o site usa as fotos do banco (enviadas e organizadas pela
// página escondida, services/gallery.ts). Estas só aparecem se a lista do banco
// não carregar. Elas foram importadas para o banco com os mesmos ids (as
// curtidas usam o id) — ver backend/src/Photos.Api/Legacy.

/** Dados da câmera (só nas fotos enviadas pela página escondida). */
export type PhotoExif = {
  camera?: string
  lens?: string
  /** mm reais da lente */
  focalLength?: number
  /** mm equivalentes em câmera "full frame" (o que se costuma dizer: 24mm, 13mm…) */
  focalLength35?: number
  aperture?: number
  /** "1/500" ou "2s" */
  exposure?: string
  iso?: number
  /** "2026-12-10T17:42:03-03:00" (hora local de onde a foto foi tirada) */
  takenAt?: string
}

export type Photo = {
  id: string
  src: string
  /** Miniatura pequena, para a fileira de prévias. */
  thumb: string
  alt: string
  width: number
  height: number
  caption: string
  /** Ficha técnica em uma linha. */
  meta: string
  /** Versões prontas (nas fotos do código, saem do caminho da foto). */
  wall?: string
  blurBg?: string
  blurAmb?: string
  exif?: PhotoExif
}

/**
 * Foto vinda de outro endereço (a prévia de testes lê direto do armazenamento
 * do Neon): pedir com CORS, senão o navegador não deixa ler as cores (paleta e
 * luz). No site principal as fotos vêm do próprio endereço (/media).
 */
export const corsFor = (src: string) => {
  try {
    return new URL(src, window.location.href).origin === window.location.origin
      ? undefined
      : ('anonymous' as const)
  } catch {
    return undefined
  }
}

/** Versão pequena para o muro da abertura. */
export const wallOf = (photo: Photo) => photo.wall ?? photo.src.replace('/photos/', '/photos/wall/')

/** Desfoque pronto: 'bg' (fundo escuro) ou 'amb' (luz em volta da foto). */
export const blurOf = (photo: Photo, kind: 'bg' | 'amb') =>
  (kind === 'bg' ? photo.blurBg : photo.blurAmb) ??
  photo.src.replace('/photos/', '/photos/blur/').replace(/\.\w+$/, `-${kind}.webp`)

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
  {
    id: 'predios-batel',
    src: '/photos/predios-batel.webp',
    thumb: '/photos/thumbs/predios-batel.webp',
    alt: 'Prédios com detalhes laranja e janelas de vidro em Curitiba, com fios e postes em primeiro plano e carros estacionados',
    width: 1200,
    height: 1600,
    caption: 'Curitiba',
    meta: 'iPhone',
  },
  {
    id: 'quartel',
    src: '/photos/quartel.webp',
    thumb: '/photos/thumbs/quartel.webp',
    alt: 'Avenida de um quartel com araucárias, prédio de telhado laranja e blindados expostos no gramado, sob céu azul',
    width: 1200,
    height: 1600,
    caption: 'Quartel',
    meta: 'iPhone',
  },
  {
    id: 'praca-japao-lago',
    src: '/photos/praca-japao-lago.webp',
    thumb: '/photos/thumbs/praca-japao-lago.webp',
    alt: 'Lago da Praça do Japão com a casa de chá ao fundo, entre árvores e prédios altos',
    width: 1200,
    height: 1600,
    caption: 'Praça do Japão',
    meta: 'iPhone',
  },
  {
    id: 'opera-de-arame',
    src: '/photos/opera-de-arame.webp',
    thumb: '/photos/thumbs/opera-de-arame.webp',
    alt: 'Passarela de grade metálica levando à entrada iluminada da Ópera de Arame, à noite',
    width: 1200,
    height: 1600,
    caption: 'Ópera de Arame',
    meta: 'iPhone',
  },
  {
    id: 'opera-lago',
    src: '/photos/opera-lago.webp',
    thumb: '/photos/thumbs/opera-lago.webp',
    alt: 'Lago da antiga pedreira ao lado da Ópera de Arame, à noite, com o paredão de pedra e árvores iluminadas',
    width: 1200,
    height: 1600,
    caption: 'Ópera de Arame',
    meta: 'iPhone',
  },
  {
    id: 'bar',
    src: '/photos/bar.webp',
    thumb: '/photos/thumbs/bar.webp',
    alt: 'Interior de um bar com paredes de tijolo pintado de branco, cadeiras de fibra e um quadro colorido na parede',
    width: 1200,
    height: 1600,
    caption: 'Bar',
    meta: 'iPhone',
  },
  {
    id: 'mirante-1',
    src: '/photos/mirante-1.webp',
    thumb: '/photos/thumbs/mirante-1.webp',
    alt: 'Vista do alto de um morro de pedra sobre mata fechada e a cidade ao longe, sob céu nublado',
    width: 1200,
    height: 1600,
    caption: 'Mirante',
    meta: 'iPhone',
  },
  {
    id: 'mirante-2',
    src: '/photos/mirante-2.webp',
    thumb: '/photos/thumbs/mirante-2.webp',
    alt: 'Rocha no topo do morro com bromélias e a mata se estendendo até o horizonte, sob nuvens carregadas',
    width: 1200,
    height: 1600,
    caption: 'Mirante',
    meta: 'iPhone',
  },
  {
    id: 'serra-neblina',
    src: '/photos/serra-neblina.webp',
    thumb: '/photos/thumbs/serra-neblina.webp',
    alt: 'Picos da serra cobertos de mata, com neblina subindo pelo vale e céu azul',
    width: 1200,
    height: 1600,
    caption: 'Serra',
    meta: 'iPhone',
  },
  {
    id: 'serra-sol',
    src: '/photos/serra-sol.webp',
    thumb: '/photos/thumbs/serra-sol.webp',
    alt: 'Mar de nuvens sobre a serra, com rochas e mata em primeiro plano e o sol no alto',
    width: 1200,
    height: 1600,
    caption: 'Serra',
    meta: 'iPhone',
  },
]
