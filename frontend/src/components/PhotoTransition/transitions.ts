// Transições entre fotos, desenhadas por cima da foto nova enquanto ela troca.
// Inspiradas no React Bits (https://reactbits.dev, David Haz, licença MIT +
// Commons Clause):
// - Derreter, Ondas, Fatias e Redemoinho: o shader do Morph Slider, portado
//   para WebGL puro (sem a biblioteca ogl) e sem a vinheta no começo e no fim,
//   para a troca terminar exatamente na foto.
// - Pixels: o Pixel Transition (quadradinhos que acendem e revelam a foto nova).
// - Mosaico: a ideia do Pixel Swap (a foto vira blocos e volta já trocada).

export type TransitionId =
  | 'carrossel'
  | 'empilhar'
  | 'pilha'
  | 'circular'
  | 'troca'
  | 'derreter'
  | 'ondas'
  | 'fatias'
  | 'redemoinho'
  | 'pixels'
  | 'mosaico'

/**
 * `layout`: muda o jeito de mostrar as fotos (a fila inteira se move);
 * `effect`: a fila fica como no carrossel e a troca é desenhada por cima.
 */
export const TRANSITIONS: { id: TransitionId; label: string; group: 'layout' | 'effect' }[] = [
  { id: 'carrossel', label: 'Carrossel', group: 'layout' },
  // layouts inspirados no React Bits: Scroll Stack, Stack, Circular Gallery e Card Swap
  { id: 'empilhar', label: 'Empilhar', group: 'layout' },
  { id: 'pilha', label: 'Pilha', group: 'layout' },
  { id: 'circular', label: 'Curva', group: 'layout' },
  { id: 'troca', label: 'Cartas', group: 'layout' },
  { id: 'derreter', label: 'Derreter', group: 'effect' },
  { id: 'ondas', label: 'Ondas', group: 'effect' },
  { id: 'fatias', label: 'Fatias', group: 'effect' },
  { id: 'redemoinho', label: 'Redemoinho', group: 'effect' },
  { id: 'pixels', label: 'Pixels', group: 'effect' },
  { id: 'mosaico', label: 'Mosaico', group: 'effect' },
]

/** Muda o layout da fila (em vez de desenhar um efeito por cima)? */
export const isLayout = (id: TransitionId) =>
  TRANSITIONS.find((t) => t.id === id)?.group === 'layout'

/** Duração de cada efeito (ms). */
const DURATION: Partial<Record<TransitionId, number>> = {
  derreter: 1100,
  ondas: 1100,
  fatias: 1000,
  redemoinho: 1100,
  pixels: 950,
  mosaico: 900,
}

/** Precisa de WebGL (e de cópias das fotos que a WebGL pode ler)? */
export const usesWebGL = (id: TransitionId) =>
  id === 'derreter' || id === 'ondas' || id === 'fatias' || id === 'redemoinho'

const MODE: Partial<Record<TransitionId, number>> = {
  derreter: 0,
  ondas: 1,
  fatias: 2,
  redemoinho: 3,
}

type Source = HTMLImageElement

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)
const smooth = (t: number) => t * t * (3 - 2 * t)
const hash = (x: number, y: number) => {
  let h = Math.imul(x + 1, 0x27d4eb2d) ^ Math.imul(y + 1, 0x165667b1)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Desenha `img` cobrindo o retângulo (como object-fit: cover). */
function drawCover(
  ctx: CanvasRenderingContext2D,
  img: Source,
  w: number,
  h: number,
  sx = 0,
  sy = 0,
  sw = w,
  sh = h,
) {
  const iw = img.naturalWidth || w
  const ih = img.naturalHeight || h
  const scale = Math.max(w / iw, h / ih)
  const ox = (w - iw * scale) / 2
  const oy = (h - ih * scale) / 2
  // pedaço da imagem que cai no retângulo (sx, sy, sw, sh) da tela
  ctx.drawImage(img, (sx - ox) / scale, (sy - oy) / scale, sw / scale, sh / scale, sx, sy, sw, sh)
}

// ---------- Pixels / Mosaico (canvas 2D) ----------

function frame2D(
  kind: 'pixels' | 'mosaico',
  ctx: CanvasRenderingContext2D,
  from: Source,
  to: Source,
  w: number,
  h: number,
  t: number,
  dir: number,
  scratch: HTMLCanvasElement,
) {
  if (kind === 'mosaico') {
    // a foto vira blocos cada vez maiores, troca no meio e volta a ficar nítida
    const env = Math.sin(t * Math.PI)
    const block = Math.max(1, Math.round(1 + env * Math.min(w, h) * 0.09))
    const img = t < 0.5 ? from : to
    const sw = Math.max(1, Math.round(w / block))
    const sh = Math.max(1, Math.round(h / block))
    scratch.width = sw
    scratch.height = sh
    const s = scratch.getContext('2d')!
    s.imageSmoothingEnabled = true
    drawCover(s, img, sw, sh)
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, w, h)
    ctx.drawImage(scratch, 0, 0, sw, sh, 0, 0, w, h)
    ctx.imageSmoothingEnabled = true
    return
  }

  // pixels: cada quadradinho acende em branco, troca para a foto nova e apaga
  const size = Math.max(14, Math.round(Math.min(w, h) / 18))
  const cols = Math.ceil(w / size)
  const rows = Math.ceil(h / size)
  drawCover(ctx, from, w, h)
  const WINDOW = 0.38
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // ordem: na direção da troca, com um pouco de acaso
      const along = dir >= 0 ? c / cols : 1 - c / cols
      const start = clamp(along * 0.45 + hash(c, r) * 0.17, 0, 1 - WINDOW)
      const k = clamp((t - start) / WINDOW, 0, 1)
      if (k <= 0) continue
      const x = c * size
      const y = r * size
      const cw = Math.min(size, w - x)
      const ch = Math.min(size, h - y)
      if (k >= 0.5) drawCover(ctx, to, w, h, x, y, cw, ch)
      // o branco cresce até cobrir o quadrado e depois some
      const pop = k < 0.5 ? smooth(k * 2) : 1 - smooth((k - 0.5) * 2)
      if (pop > 0.01) {
        const s = Math.max(0, size * (k < 0.5 ? pop : 1))
        ctx.globalAlpha = k < 0.5 ? 0.92 : pop * 0.92
        ctx.fillStyle = '#f3f1ea'
        ctx.fillRect(x + (size - s) / 2, y + (size - s) / 2, s, s)
        ctx.globalAlpha = 1
      }
    }
  }
}

// ---------- Derreter / Ondas / Fatias / Redemoinho (WebGL) ----------

const VERTEX = `
attribute vec2 position;
varying vec2 vUv;
void main() {
  vUv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}
`

// Shader do Morph Slider (React Bits), com a vinheta só no meio da troca.
const FRAGMENT = `
precision highp float;
uniform sampler2D tCurrent;
uniform sampler2D tNext;
uniform vec2 uResolution;
uniform vec2 uCurrentSize;
uniform vec2 uNextSize;
uniform float uProgress;
uniform float uDir;
uniform int uMode;
uniform float uIntensity;
uniform float uScale;
uniform float uAberration;
varying vec2 vUv;
const float PI = 3.14159265359;

float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i); float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0)); float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0; float a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.0; a *= 0.5; }
  return v;
}
mat2 rot(float a) { float s = sin(a); float c = cos(a); return mat2(c, -s, s, c); }
vec2 coverUV(vec2 uv, vec2 res, vec2 img) {
  float ratio = (res.x / max(res.y, 1.0)) / max(img.x / max(img.y, 1.0), 0.0001);
  vec2 s = vec2(1.0);
  if (ratio > 1.0) s.y = 1.0 / ratio; else s.x = ratio;
  return (uv - 0.5) * s + 0.5;
}
void main() {
  float p = clamp(uProgress, 0.0, 1.0);
  float env = sin(p * PI);
  vec2 uv = vUv;
  vec2 uvC = uv;
  vec2 uvN = uv;
  float m = smoothstep(0.0, 1.0, p);
  if (uMode == 3) {
    vec2 c = uv - 0.5;
    float ang = env * uIntensity * 3.5 * (1.0 - length(c));
    uvC = rot(ang) * c + 0.5;
    uvN = rot(-ang) * c + 0.5;
  } else if (uMode == 1) {
    vec2 origin = vec2(0.5);
    float d = distance(uv, origin);
    float ring = p * 1.6;
    float wave = sin((d - ring) * 30.0) * env;
    vec2 dir = normalize(uv - origin + 1e-4);
    vec2 disp = dir * wave * uIntensity * 0.25;
    uvC = uv + disp;
    uvN = uv + disp * 0.6;
    m = 1.0 - smoothstep(ring - 0.03, ring + 0.03, d);
  } else if (uMode == 2) {
    float row = floor(uv.y * 14.0);
    float rnd = hash11(row);
    vec2 disp = vec2((rnd - 0.5) * env * uIntensity * 0.6, 0.0);
    uvC = uv + disp;
    uvN = uv + disp;
    float localX = uDir > 0.0 ? uv.x : 1.0 - uv.x;
    float th = p * 1.5 - 0.25 + (rnd - 0.5) * 0.25;
    m = 1.0 - smoothstep(th - 0.06, th + 0.06, localX);
  } else {
    float nn = fbm(uv * uScale);
    float warp = fbm(uv * uScale * 1.7);
    vec2 g = vec2(nn, warp) - 0.5;
    uvC = uv + g * uIntensity * 0.5 * p;
    uvN = uv - g * uIntensity * 0.5 * (1.0 - p);
    m = smoothstep(nn - 0.15, nn + 0.15, p);
  }
  vec2 sC = coverUV(uvC, uResolution, uCurrentSize);
  vec2 sN = coverUV(uvN, uResolution, uNextSize);
  float ca = uAberration * env * 0.03;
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

type GL = {
  gl: WebGLRenderingContext
  program: WebGLProgram
  textures: [WebGLTexture, WebGLTexture]
  u: Record<string, WebGLUniformLocation | null>
}
const glCache = new WeakMap<HTMLCanvasElement, GL | null>()

function setupGL(canvas: HTMLCanvasElement): GL | null {
  if (glCache.has(canvas)) return glCache.get(canvas)!
  let result: GL | null = null
  const gl = canvas.getContext('webgl', { premultipliedAlpha: false, antialias: false })
  if (gl) {
    const shader = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null
    }
    const vs = shader(gl.VERTEX_SHADER, VERTEX)
    const fs = shader(gl.FRAGMENT_SHADER, FRAGMENT)
    const program = gl.createProgram()
    if (vs && fs && program) {
      gl.attachShader(program, vs)
      gl.attachShader(program, fs)
      gl.linkProgram(program)
      if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.useProgram(program)
        const buffer = gl.createBuffer()
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        // um triângulo que cobre a tela toda
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
        const loc = gl.getAttribLocation(program, 'position')
        gl.enableVertexAttribArray(loc)
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
        const texture = () => {
          const t = gl.createTexture()!
          gl.bindTexture(gl.TEXTURE_2D, t)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
          return t
        }
        const names = [
          'tCurrent',
          'tNext',
          'uResolution',
          'uCurrentSize',
          'uNextSize',
          'uProgress',
          'uDir',
          'uMode',
          'uIntensity',
          'uScale',
          'uAberration',
        ]
        const u = Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(program, n)]))
        result = { gl, program, textures: [texture(), texture()], u }
      }
    }
  }
  glCache.set(canvas, result)
  return result
}

function upload(g: GL, unit: 0 | 1, img: Source) {
  const { gl } = g
  gl.activeTexture(unit === 0 ? gl.TEXTURE0 : gl.TEXTURE1)
  gl.bindTexture(gl.TEXTURE_2D, g.textures[unit])
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img)
}

/**
 * Toca a transição de `from` para `to` no canvas (que já está por cima da foto
 * nova, do mesmo tamanho). Chama `onDone` no fim. Retorna uma função que
 * cancela. Se não der (sem WebGL, foto que a WebGL não pode ler), termina na
 * hora — a troca acontece sem efeito.
 */
export function playTransition(
  canvas: HTMLCanvasElement,
  from: Source,
  to: Source,
  kind: TransitionId,
  dir: number,
  onDone: () => void,
): () => void {
  const rect = canvas.getBoundingClientRect()
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const w = Math.max(1, Math.round(rect.width * dpr))
  const h = Math.max(1, Math.round(rect.height * dpr))
  canvas.width = w
  canvas.height = h
  const ms = DURATION[kind] ?? 900
  let raf = 0
  let done = false
  const finish = () => {
    if (done) return
    done = true
    cancelAnimationFrame(raf)
    release()
    onDone()
  }

  let draw: ((t: number) => void) | null = null
  let release = () => {}
  if (usesWebGL(kind)) {
    const g = setupGL(canvas)
    // cada troca usa um canvas novo: devolve o contexto da WebGL no fim (o
    // navegador só aguenta alguns abertos)
    if (g) release = () => g.gl.getExtension('WEBGL_lose_context')?.loseContext()
    if (g) {
      try {
        upload(g, 0, from)
        upload(g, 1, to)
        const { gl, u } = g
        gl.viewport(0, 0, w, h)
        gl.uniform1i(u.tCurrent, 0)
        gl.uniform1i(u.tNext, 1)
        gl.uniform2f(u.uResolution, w, h)
        gl.uniform2f(u.uCurrentSize, from.naturalWidth, from.naturalHeight)
        gl.uniform2f(u.uNextSize, to.naturalWidth, to.naturalHeight)
        gl.uniform1f(u.uDir, dir >= 0 ? 1 : -1)
        gl.uniform1i(u.uMode, MODE[kind] ?? 0)
        gl.uniform1f(u.uIntensity, 0.55)
        gl.uniform1f(u.uScale, 2.4)
        gl.uniform1f(u.uAberration, 0.35)
        draw = (t) => {
          gl.uniform1f(u.uProgress, easeInOut(t))
          gl.drawArrays(gl.TRIANGLES, 0, 3)
        }
      } catch {
        draw = null // foto de outro endereço sem permissão: sem efeito
      }
    }
  } else if (kind === 'pixels' || kind === 'mosaico') {
    const ctx = canvas.getContext('2d')
    const scratch = document.createElement('canvas')
    if (ctx) draw = (t) => frame2D(kind, ctx, from, to, w, h, t, dir, scratch)
  }

  if (!draw) {
    queueMicrotask(finish)
    return finish
  }
  const paint = draw
  paint(0)
  const start = performance.now()
  const tick = (now: number) => {
    const t = Math.min(1, (now - start) / ms)
    paint(t)
    if (t < 1) raf = requestAnimationFrame(tick)
    else finish()
  }
  raf = requestAnimationFrame(tick)
  return finish
}
