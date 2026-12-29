// Layouts e efeitos de troca de foto, inspirados no React Bits
// (https://reactbits.dev, David Haz, licença MIT + Commons Clause).
//
// Layout = como a fila de fotos fica na tela (o PhotoHero posiciona as fotos).
// Efeito = como a foto da frente vira a próxima (desenhado aqui, num canvas
// por cima dela). Os dois se combinam: dá para ter Pilha com Ondas, por exemplo.
//
// Efeitos:
// - Líquido: o Liquid Drag (uma lente de vidro líquido varre a foto).
// - Derreter, Ondas, Fatias, Redemoinho: o shader do Morph Slider.
//   Os dois shaders foram portados para WebGL 1 puro (sem ogl/gsap).
// - Pixels: o Pixel Transition. Mosaico: a ideia do Pixel Swap.

export type LayoutId = 'carrossel' | 'empilhar' | 'pilha' | 'curva' | 'cartas' | 'espiral' | 'leque'

export type EffectId =
  'nenhum' | 'liquido' | 'derreter' | 'ondas' | 'fatias' | 'redemoinho' | 'pixels' | 'mosaico'

export const LAYOUTS: { id: LayoutId; label: string }[] = [
  { id: 'carrossel', label: 'Carrossel' }, // Depth Carousel
  { id: 'empilhar', label: 'Empilhar' }, // Scroll Stack
  { id: 'pilha', label: 'Pilha' }, // Stack
  { id: 'curva', label: 'Curva' }, // Circular Gallery
  { id: 'cartas', label: 'Cartas' }, // Card Swap
  { id: 'espiral', label: 'Espiral' }, // Infinite Spiral
  { id: 'leque', label: 'Leque' }, // Bounce Cards
]

export const EFFECTS: { id: EffectId; label: string }[] = [
  { id: 'nenhum', label: 'Nenhum' },
  { id: 'liquido', label: 'Líquido' },
  { id: 'derreter', label: 'Derreter' },
  { id: 'ondas', label: 'Ondas' },
  { id: 'fatias', label: 'Fatias' },
  { id: 'redemoinho', label: 'Redemoinho' },
  { id: 'pixels', label: 'Pixels' },
  { id: 'mosaico', label: 'Mosaico' },
]

const DURATION: Record<EffectId, number> = {
  nenhum: 0,
  liquido: 1200,
  derreter: 1100,
  ondas: 1100,
  fatias: 1000,
  redemoinho: 1100,
  pixels: 950,
  mosaico: 900,
}

/** Desenhado pela WebGL (precisa de fotos que a WebGL possa ler)? */
export const usesWebGL = (id: EffectId) =>
  id === 'liquido' || id === 'derreter' || id === 'ondas' || id === 'fatias' || id === 'redemoinho'

const MORPH_MODE: Partial<Record<EffectId, number>> = {
  derreter: 0,
  ondas: 1,
  fatias: 2,
  redemoinho: 3,
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)
const smooth = (t: number) => t * t * (3 - 2 * t)
const hash = (x: number, y: number) => {
  let h = Math.imul(x + 1, 0x27d4eb2d) ^ Math.imul(y + 1, 0x165667b1)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** A foto num canvas do tamanho da tela (como object-fit: cover), uma vez só. */
function rendered(img: HTMLImageElement, w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  const iw = img.naturalWidth || w
  const ih = img.naturalHeight || h
  const scale = Math.max(w / iw, h / ih)
  ctx.drawImage(img, (w - iw * scale) / 2, (h - ih * scale) / 2, iw * scale, ih * scale)
  return canvas
}

// ---------- Pixels / Mosaico (canvas 2D) ----------
// As duas fotos são desenhadas uma vez no tamanho da tela; cada quadro só copia
// pedaços prontos (antes recortava a foto grande centenas de vezes por quadro).

function painter2D(
  kind: 'pixels' | 'mosaico',
  ctx: CanvasRenderingContext2D,
  fromImg: HTMLImageElement,
  toImg: HTMLImageElement,
  w: number,
  h: number,
  dir: number,
) {
  const from = rendered(fromImg, w, h)
  const to = rendered(toImg, w, h)
  if (kind === 'mosaico') {
    const scratch = document.createElement('canvas')
    const s = scratch.getContext('2d')!
    return (t: number) => {
      // a foto vira blocos cada vez maiores, troca no meio e volta a ficar nítida
      const env = Math.sin(t * Math.PI)
      const block = Math.max(1, Math.round(1 + env * Math.min(w, h) * 0.09))
      const sw = Math.max(1, Math.round(w / block))
      const sh = Math.max(1, Math.round(h / block))
      if (scratch.width !== sw) scratch.width = sw
      if (scratch.height !== sh) scratch.height = sh
      s.drawImage(t < 0.5 ? from : to, 0, 0, sw, sh)
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(scratch, 0, 0, sw, sh, 0, 0, w, h)
      ctx.imageSmoothingEnabled = true
    }
  }
  // pixels: cada quadradinho acende em branco, troca para a foto nova e apaga
  const size = Math.max(14, Math.round(Math.min(w, h) / 18))
  const cols = Math.ceil(w / size)
  const rows = Math.ceil(h / size)
  const WINDOW = 0.38
  const starts = new Float32Array(cols * rows)
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const along = dir >= 0 ? c / cols : 1 - c / cols
      starts[r * cols + c] = clamp(along * 0.45 + hash(c, r) * 0.17, 0, 1 - WINDOW)
    }
  return (t: number) => {
    ctx.drawImage(from, 0, 0)
    ctx.fillStyle = '#f3f1ea'
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const k = clamp((t - starts[r * cols + c]) / WINDOW, 0, 1)
        if (k <= 0) continue
        const x = c * size
        const y = r * size
        if (k >= 0.5) ctx.drawImage(to, x, y, size, size, x, y, size, size)
        const pop = k < 0.5 ? smooth(k * 2) : 1 - smooth((k - 0.5) * 2)
        if (pop > 0.01) {
          const sq = k < 0.5 ? size * pop : size
          ctx.globalAlpha = k < 0.5 ? 0.92 : pop * 0.92
          ctx.fillRect(x + (size - sq) / 2, y + (size - sq) / 2, sq, sq)
          ctx.globalAlpha = 1
        }
      }
    }
  }
}

// ---------- WebGL (Líquido e os do Morph Slider) ----------

const VERTEX = `
attribute vec2 position;
varying vec2 vUv;
void main() {
  vUv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}
`

const COMMON = `
precision highp float;
uniform sampler2D tCurrent;
uniform sampler2D tNext;
uniform vec2 uResolution;
uniform vec2 uCurrentSize;
uniform vec2 uNextSize;
uniform float uProgress;
uniform float uDir;
varying vec2 vUv;
const float PI = 3.14159265359;
vec2 coverUV(vec2 uv, vec2 res, vec2 img) {
  float ratio = (res.x / max(res.y, 1.0)) / max(img.x / max(img.y, 1.0), 0.0001);
  vec2 s = vec2(1.0);
  if (ratio > 1.0) s.y = 1.0 / ratio; else s.x = ratio;
  return (uv - 0.5) * s + 0.5;
}
`

// Morph Slider (React Bits), com a vinheta só no meio da troca.
const MORPH = `${COMMON}
uniform int uMode;
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0; float a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.0; a *= 0.5; }
  return v;
}
mat2 rot(float a) { float s = sin(a); float c = cos(a); return mat2(c, -s, s, c); }
void main() {
  float p = clamp(uProgress, 0.0, 1.0);
  float env = sin(p * PI);
  float intensity = 0.55;
  vec2 uv = vUv;
  vec2 uvC = uv;
  vec2 uvN = uv;
  float m = smoothstep(0.0, 1.0, p);
  if (uMode == 3) {
    vec2 c = uv - 0.5;
    float ang = env * intensity * 3.5 * (1.0 - length(c));
    uvC = rot(ang) * c + 0.5;
    uvN = rot(-ang) * c + 0.5;
  } else if (uMode == 1) {
    float d = distance(uv, vec2(0.5));
    float ring = p * 1.6;
    float wave = sin((d - ring) * 30.0) * env;
    vec2 disp = normalize(uv - 0.5 + 1e-4) * wave * intensity * 0.25;
    uvC = uv + disp;
    uvN = uv + disp * 0.6;
    m = 1.0 - smoothstep(ring - 0.03, ring + 0.03, d);
  } else if (uMode == 2) {
    float rnd = hash11(floor(uv.y * 14.0));
    vec2 disp = vec2((rnd - 0.5) * env * intensity * 0.6, 0.0);
    uvC = uv + disp;
    uvN = uv + disp;
    float localX = uDir > 0.0 ? uv.x : 1.0 - uv.x;
    float th = p * 1.5 - 0.25 + (rnd - 0.5) * 0.25;
    m = 1.0 - smoothstep(th - 0.06, th + 0.06, localX);
  } else {
    float nn = fbm(uv * 2.4);
    vec2 g = vec2(nn, fbm(uv * 4.08)) - 0.5;
    uvC = uv + g * intensity * 0.5 * p;
    uvN = uv - g * intensity * 0.5 * (1.0 - p);
    m = smoothstep(nn - 0.15, nn + 0.15, p);
  }
  vec2 sC = coverUV(uvC, uResolution, uCurrentSize);
  vec2 sN = coverUV(uvN, uResolution, uNextSize);
  float ca = 0.35 * env * 0.03;
  vec3 colC = vec3(texture2D(tCurrent, sC + vec2(ca, 0.0)).r, texture2D(tCurrent, sC).g,
                   texture2D(tCurrent, sC - vec2(ca, 0.0)).b);
  vec3 colN = vec3(texture2D(tNext, sN + vec2(ca, 0.0)).r, texture2D(tNext, sN).g,
                   texture2D(tNext, sN - vec2(ca, 0.0)).b);
  vec3 col = mix(colC, colN, m);
  float vig = smoothstep(1.25, 0.25, length(uv - 0.5));
  col = mix(col, vec3(0.05), (1.0 - vig) * 0.28 * env);
  gl_FragColor = vec4(col, 1.0);
}
`

// Liquid Drag (React Bits): a borda de uma lente de vidro líquido atravessa a
// foto, entortando e separando as cores, com brilhos na crista. A foto nova vem
// por trás da borda. Adaptado: cada lado é a foto inteira (no original eram
// título e produto sobre uma cor), e a "velocidade" vem da própria animação.
const LIQUID = `${COMMON}
uniform float uVelocity;
float bell(float x) { return exp(-x * x); }
float tanh1(float x) { float e = exp(2.0 * clamp(x, -9.0, 9.0)); return (e - 1.0) / (e + 1.0); }
vec3 pick(sampler2D tex, vec2 p, vec2 size, float split) {
  vec2 s = coverUV(p, uResolution, size);
  if (split < 0.00005) return texture2D(tex, s).rgb;
  return vec3(texture2D(tex, s - vec2(split, 0.0)).r, texture2D(tex, s).g,
              texture2D(tex, s + vec2(split, 0.0)).b);
}
void main() {
  float progress = clamp(uProgress, 0.0, 1.0);
  // indo para a foto anterior, a lente vem do outro lado
  vec2 uv = vec2(uDir > 0.0 ? vUv.x : 1.0 - vUv.x, 1.0 - vUv.y);
  float amount = smoothstep(0.0, 0.18, min(progress, 1.0 - progress));
  float speed = clamp(uVelocity, -3.0, 3.0);
  float y = uv.y - 0.5;
  float bow = bell(y * 3.45);
  float curl = cos(uv.y * 6.28 - 0.45) * 0.017;
  float edge = 1.125 - 1.25 * progress + amount * (curl + 0.035 * speed - 0.185 * tanh1(speed * 0.62) * bow);
  float d = uv.x - edge;
  float w = 1.0 + 0.08 * sin(uv.y * 5.4 - progress * 4.0) - 0.16 * bow;
  float x = d / w;
  float lens = bell(x * (14.0 + 2.0 * bow));
  float band = bell(x * 6.2);
  vec2 p = uv;
  p.x += (x * 1.22 * lens - 0.004 * sin(x * 48.0) * band + 0.012 * speed * band) * amount;
  p.y += (y * 0.023 * lens + 0.013 * sin(uv.y * 7.5 + x * 21.0) * band) * amount;
  float split = (0.006 * lens + 0.0018 * band) * amount;
  float mixEdge = smoothstep(-0.014, 0.014, d);
  // a foto também anda um pouco de lado enquanto a lente passa
  vec2 pA = vec2(p.x + progress * 0.08, p.y);
  vec2 pB = vec2(p.x - (1.0 - progress) * 0.08, p.y);
  vec2 back = vec2(uDir > 0.0 ? pA.x : 1.0 - pA.x, 1.0 - pA.y);
  vec2 front = vec2(uDir > 0.0 ? pB.x : 1.0 - pB.x, 1.0 - pB.y);
  vec3 color = pick(tCurrent, back, uCurrentSize, split);
  if (mixEdge > 0.0) color = mix(color, pick(tNext, front, uNextSize, split), mixEdge);
  float ridge = x + 0.023 * cos(uv.y * 6.28) + 0.008 + 0.008 * sin(uv.y * 14.0);
  float glint = smoothstep(-1.25, 1.25, speed);
  float gleam = 0.19 * bell(ridge * 63.0) + 0.095 * bell(ridge * 34.0);
  gleam += mix(0.23, 0.035, glint) * bell((ridge + 0.083) * 90.0);
  gleam += mix(0.052, 0.223, glint) * bell((ridge - 0.134) * 92.0);
  gleam += 0.075 * bell((ridge - 0.207) * 52.0) + 0.061 * bell((ridge + 0.174) * 44.0);
  color += amount * (gleam * (1.0 - color * 0.62) + 0.13 * band * (0.53 - color));
  gl_FragColor = vec4(color, 1.0);
}
`

type Program = { program: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }
type Renderer = {
  canvas: HTMLCanvasElement
  gl: WebGLRenderingContext
  morph: Program
  liquid: Program
  textures: Map<string, { tex: WebGLTexture; w: number; h: number }>
}

// Um canvas e um contexto WebGL só para o site inteiro, com os shaders já
// compilados e as fotos já enviadas para a placa de vídeo. Antes cada troca
// criava tudo de novo, e o começo de cada efeito travava.
let renderer: Renderer | null | undefined
const MAX_TEXTURE = 1024 // lado maior das fotos na placa (o efeito dura 1 s; não precisa de mais)
const MAX_TEXTURES = 8

function getRenderer(): Renderer | null {
  if (renderer !== undefined) return renderer
  renderer = null
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl', {
    premultipliedAlpha: false,
    antialias: false,
    depth: false,
  })
  if (!gl) return null
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null
  }
  const vs = compile(gl.VERTEX_SHADER, VERTEX)
  const build = (fragment: string, names: string[]): Program | null => {
    const fs = compile(gl.FRAGMENT_SHADER, fragment)
    const program = gl.createProgram()
    if (!vs || !fs || !program) return null
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.bindAttribLocation(program, 0, 'position')
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
    const all = [
      'tCurrent',
      'tNext',
      'uResolution',
      'uCurrentSize',
      'uNextSize',
      'uProgress',
      'uDir',
      ...names,
    ]
    return {
      program,
      u: Object.fromEntries(all.map((n) => [n, gl.getUniformLocation(program, n)])),
    }
  }
  const morph = build(MORPH, ['uMode'])
  const liquid = build(LIQUID, ['uVelocity'])
  if (!morph || !liquid) return null
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  // um triângulo que cobre a tela toda
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  canvas.addEventListener('webglcontextlost', () => {
    renderer = undefined // perdeu o contexto (aba em segundo plano…): recria na próxima
  })
  renderer = { canvas, gl, morph, liquid, textures: new Map() }
  return renderer
}

/** Textura da foto, enviada uma vez só (reduzida a no máximo 1024 px). */
function textureOf(r: Renderer, img: HTMLImageElement, ready?: ImageBitmap) {
  const key = img.src
  const cached = r.textures.get(key)
  if (cached) {
    // usada de novo: vai para o fim da fila (as mais antigas saem primeiro)
    r.textures.delete(key)
    r.textures.set(key, cached)
    return cached
  }
  const { gl } = r
  const iw = img.naturalWidth
  const ih = img.naturalHeight
  const scale = Math.min(1, MAX_TEXTURE / Math.max(iw, ih))
  let source: TexImageSource = ready ?? img
  if (!ready && scale < 1) {
    const c = document.createElement('canvas')
    c.width = Math.round(iw * scale)
    c.height = Math.round(ih * scale)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    source = c
  }
  const tex = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source)
  const entry = { tex, w: iw, h: ih }
  r.textures.set(key, entry)
  while (r.textures.size > MAX_TEXTURES) {
    const [oldKey, old] = r.textures.entries().next().value!
    gl.deleteTexture(old.tex)
    r.textures.delete(oldKey)
  }
  return entry
}

/**
 * Deixa a foto pronta na placa de vídeo antes de ser preciso, para a troca
 * começar sem esperar. A foto é reduzida pelo navegador fora da tela
 * (createImageBitmap) e enviada uma por vez, só quando nenhum efeito está
 * tocando — enviar no meio de um efeito era o que fazia ele engasgar.
 */
const queue: HTMLImageElement[] = []
let preparing = false
let playing = 0
export function prepareTexture(img: HTMLImageElement | null) {
  if (!img?.complete || !img.naturalWidth) return
  const r = getRenderer()
  if (!r || r.textures.has(img.src) || queue.includes(img)) return
  queue.push(img)
  void drain()
}
async function drain() {
  if (preparing) return
  preparing = true
  try {
    while (queue.length) {
      // espera o efeito atual terminar
      while (playing > 0) await new Promise((resolve) => setTimeout(resolve, 120))
      const img = queue.shift()!
      const r = getRenderer()
      if (!r || r.textures.has(img.src)) continue
      const scale = Math.min(1, MAX_TEXTURE / Math.max(img.naturalWidth, img.naturalHeight))
      let bitmap: ImageBitmap | undefined
      try {
        bitmap = await createImageBitmap(img, {
          resizeWidth: Math.round(img.naturalWidth * scale),
          resizeHeight: Math.round(img.naturalHeight * scale),
          resizeQuality: 'medium',
          // a WebGL ignora o "virar de cabeça para baixo" em ImageBitmap: já vem virada
          imageOrientation: 'flipY',
        })
      } catch {
        bitmap = undefined // sem createImageBitmap: reduz aqui mesmo
      }
      if (playing > 0) queue.unshift(img)
      else {
        try {
          textureOf(r, img, bitmap)
        } catch {
          // foto de outro endereço sem permissão: fica sem efeito
        }
      }
      bitmap?.close()
      // um respiro entre uma foto e outra
      await new Promise((resolve) => setTimeout(resolve, 60))
    }
  } finally {
    preparing = false
  }
}

/**
 * Toca o efeito de `from` para `to` dentro de `host` (um elemento por cima da
 * foto nova, do mesmo tamanho). Chama `onDone` no fim. Retorna uma função que
 * cancela. Se não der (sem WebGL, foto sem permissão), termina na hora — a
 * troca acontece sem efeito.
 */
export function playEffect(
  host: HTMLElement,
  from: HTMLImageElement,
  to: HTMLImageElement,
  kind: EffectId,
  dir: number,
  onDone: () => void,
): () => void {
  const rect = host.getBoundingClientRect()
  // 1,5× já fica nítido num efeito de 1 s e pesa bem menos que 2× ou 3×
  const dpr = Math.min(1.5, window.devicePixelRatio || 1)
  const w = Math.max(1, Math.round(rect.width * dpr))
  const h = Math.max(1, Math.round(rect.height * dpr))
  const ms = DURATION[kind]
  let raf = 0
  let done = false
  let canvas: HTMLCanvasElement | null = null
  playing++
  const finish = () => {
    if (done) return
    done = true
    playing--
    cancelAnimationFrame(raf)
    canvas?.remove()
    onDone()
  }

  let paint: ((t: number) => void) | null = null
  try {
    if (usesWebGL(kind)) {
      const r = getRenderer()
      if (r) {
        const a = textureOf(r, from)
        const b = textureOf(r, to)
        const { gl } = r
        const prog = kind === 'liquido' ? r.liquid : r.morph
        canvas = r.canvas
        if (canvas.width !== w) canvas.width = w
        if (canvas.height !== h) canvas.height = h
        gl.viewport(0, 0, w, h)
        gl.useProgram(prog.program)
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, a.tex)
        gl.activeTexture(gl.TEXTURE1)
        gl.bindTexture(gl.TEXTURE_2D, b.tex)
        const { u } = prog
        gl.uniform1i(u.tCurrent, 0)
        gl.uniform1i(u.tNext, 1)
        gl.uniform2f(u.uResolution, w, h)
        gl.uniform2f(u.uCurrentSize, a.w, a.h)
        gl.uniform2f(u.uNextSize, b.w, b.h)
        gl.uniform1f(u.uDir, dir >= 0 ? 1 : -1)
        if (kind !== 'liquido') gl.uniform1i(u.uMode, MORPH_MODE[kind] ?? 0)
        paint = (t) => {
          if (kind === 'liquido') {
            // velocidade da lente: rápida no meio, parando nas pontas
            gl.uniform1f(u.uVelocity, Math.sin(t * Math.PI) * 1.8)
            gl.uniform1f(u.uProgress, smooth(t))
          } else gl.uniform1f(u.uProgress, easeInOut(t))
          gl.drawArrays(gl.TRIANGLES, 0, 3)
        }
      }
    } else if (kind === 'pixels' || kind === 'mosaico') {
      canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (ctx) paint = painter2D(kind, ctx, from, to, w, h, dir)
    }
  } catch {
    paint = null // foto de outro endereço sem permissão: sem efeito
  }

  if (!paint || !canvas || !ms) {
    queueMicrotask(finish)
    return finish
  }
  const draw = paint
  draw(0)
  host.appendChild(canvas)
  const start = performance.now()
  const tick = (now: number) => {
    const t = Math.min(1, (now - start) / ms)
    draw(t)
    if (t < 1) raf = requestAnimationFrame(tick)
    else finish()
  }
  raf = requestAnimationFrame(tick)
  return finish
}
