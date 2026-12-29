// Desenho do layout Flex: o Flex Carousel do React Bits (https://reactbits.dev,
// David Haz, licença MIT + Commons Clause), portado para WebGL 2 puro (sem ogl).
//
// Cada foto é um retângulo com folga, desenhado direto na tela: cada ponto
// procura na foto de onde ele veio. Fora de uma "lente" inclinada, a fita torce
// para cima/baixo e as cores se separam na dobra. (O original desenha as fotos
// numa imagem e torce a imagem inteira: o dobro do trabalho para a placa.)
// Diferente dele também, a largura da foto da frente nunca torce: parada, ela é
// a foto de verdade da página, no mesmo lugar.
//
// Só desenha quando algo muda: com as fotos paradas não gasta nada.

export type RibbonCard = { key: string; x: number; w: number; h: number; alpha: number }

const VS = `#version 300 es
in vec2 position;
uniform vec4 uRect;
uniform vec3 uPad; // folga: lados, em cima, embaixo
uniform vec2 uResolution;
out vec2 vPx;
void main() {
  vPx = uRect.xy + position * (0.5 * uRect.zw + vec2(uPad.x, position.y < 0.0 ? uPad.y : uPad.z));
  gl_Position = vec4(vPx.x / uResolution.x * 2.0 - 1.0, 1.0 - vPx.y / uResolution.y * 2.0, 0.0, 1.0);
}`

const TAPS = 6
const FS = `#version 300 es
precision highp float;
uniform sampler2D tMap;
uniform vec4 uRect;
uniform vec2 uResolution, uHalf;
uniform float uRadius, uAlpha, uReady, uShift, uZoom, uDpr;
uniform float uAngle, uInner, uOuter, uFlow, uDispersion, uHold;
in vec2 vPx;
out vec4 fragColor;
float box(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
// p: ponto a partir do centro da foto (px, y para baixo); d: distância da borda
float maskAt(float d) { return clamp(0.5 - d * uDpr, 0.0, 1.0) * uAlpha; }
vec2 uvOf(vec2 p) {
  float scale = 1.0 / uZoom;
  vec2 uv = vec2(p.x, -p.y) / uRect.zw * scale + 0.5;
  uv.x += uShift * (1.0 - scale) * 0.5;
  return uv;
}
void main() {
  vec2 p = vPx - uRect.xy;
  vec2 rel = vec2(vPx.x, uResolution.y - vPx.y) - uResolution * 0.5;
  // dentro da largura da foto da frente nada torce
  float side = sign(rel.x) * smoothstep(uHold, uHold + uResolution.x * 0.2, abs(rel.x));
  float spread = 0.0;
  if (side != 0.0 && uFlow != 0.0) {
    float ca = cos(uAngle), sa = sin(uAngle);
    vec2 local = vec2(ca * rel.x + sa * rel.y, -sa * rel.x + ca * rel.y);
    float nd = max(length(local / uHalf), 1e-4);
    vec2 grad = local / (uHalf * uHalf) / nd;
    float glen = max(length(grad), 1e-6);
    float edge = (nd - 1.0) / glen;
    vec2 outward = grad / glen;
    vec2 normal = vec2(ca * outward.x - sa * outward.y, sa * outward.x + ca * outward.y);
    vec2 along = vec2(-normal.y, normal.x);
    float t = clamp((edge + uInner) / (uInner + uOuter), 0.0, 1.0);
    float ramp = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
    float slope = 16.0 * t * t * (1.0 - t) * (1.0 - t);
    vec2 drift = vec2(0.0, -ramp * side * uFlow) - along * along.y * side * slope * uFlow * 0.35;
    p += vec2(drift.x, -drift.y);
    spread = -side * slope * uFlow * uDispersion;
  }
  vec2 halfSize = uRect.zw * 0.5;
  float d = box(p, halfSize, uRadius);
  float a = maskAt(d);
  if (a <= 0.0) { fragColor = vec4(0.0); return; }
  // as fotos já vêm do tamanho certo: leitura simples, sem escolher redução
  vec3 color = textureLod(tMap, uvOf(p), 0.0).rgb;
  float spreadPx = abs(spread) * uDpr;
  if (spreadPx > 0.5) {
    bool inside = d < -abs(spread); // longe da borda: não precisa medi-la
    vec3 sum = vec3(0.0), weight = vec3(0.0);
    for (int i = 0; i < ${TAPS}; i++) {
      float s = (float(i) + 0.5) / float(${TAPS});
      vec2 q = p + vec2(0.0, spread * (s - 0.5));
      vec3 w = max(1.0 - abs(vec3(s) - vec3(0.15, 0.5, 0.85)) * 2.6, 0.0);
      if (!inside) w *= maskAt(box(q, halfSize, uRadius));
      sum += textureLod(tMap, uvOf(q), 0.0).rgb * w;
      weight += w;
    }
    vec3 split = mix(color, sum / max(weight, vec3(1e-4)), clamp(weight * 2.0, 0.0, 1.0));
    color = mix(color, split, smoothstep(0.5, 1.5, spreadPx));
  }
  fragColor = vec4(mix(vec3(0.09), color, uReady) * a, a);
}`

const PIXEL_BUDGET = 2.2e6 // no máximo ~2 milhões de pixels por quadro
const TEXTURE_H = 1024
const MAX_TEXTURES = 16

type Slot = { tex: WebGLTexture; ready: boolean }

export class FlexRibbon {
  readonly canvas: HTMLCanvasElement
  private gl: WebGL2RenderingContext
  private program: { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null }
  private slots = new Map<string, Slot>()
  private blank: WebGLTexture
  private w = 0
  private h = 0
  private dpr = 1
  private quality = 1
  private slow = 0
  private queue: Promise<void> = Promise.resolve()
  private ready: Promise<void> | null = null
  lost = false

  /** Cria no canvas dado; null se o aparelho não tiver WebGL 2. */
  static create(canvas: HTMLCanvasElement) {
    try {
      const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false })
      return gl ? new FlexRibbon(canvas, gl) : null
    } catch {
      return null
    }
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.canvas = canvas
    this.gl = gl
    const program = (vs: string, fs: string) => {
      const p = gl.createProgram()!
      for (const [type, src] of [
        [gl.VERTEX_SHADER, vs],
        [gl.FRAGMENT_SHADER, fs],
      ] as const) {
        const s = gl.createShader(type)!
        gl.shaderSource(s, src)
        gl.compileShader(s)
        gl.attachShader(p, s)
      }
      gl.bindAttribLocation(p, 0, 'position')
      gl.linkProgram(p) // compila em paralelo; quem espera é compiled()
      const cache = new Map<string, WebGLUniformLocation | null>()
      const u = (n: string) => {
        if (!cache.has(n)) cache.set(n, gl.getUniformLocation(p, n))
        return cache.get(n)!
      }
      return { p, u }
    }
    this.program = program(VS, FS)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    this.blank = this.texture()
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    canvas.addEventListener('webglcontextlost', () => (this.lost = true))
  }

  private texture() {
    const { gl } = this
    const t = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, t)
    for (const [k, v] of [
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v)
    return t
  }

  resize(w: number, h: number) {
    const dpr =
      this.quality * Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(PIXEL_BUDGET / (w * h)))
    if (w === this.w && h === this.h && dpr === this.dpr) return
    Object.assign(this, { w, h, dpr })
    const { canvas } = this
    canvas.width = Math.max(2, Math.round(w * dpr))
    canvas.height = Math.max(2, Math.round(h * dpr))
  }

  /**
   * Chamado a cada quadro em movimento com o tempo dele (s). Se o aparelho não
   * acompanha, desenha com menos resolução (até a metade) em vez de travar.
   */
  pace(dt: number) {
    this.slow = dt > 0.021 ? this.slow + 1 : Math.max(0, this.slow - 0.5)
    if (this.slow < 8 || this.quality < 0.55) return
    this.slow = 0
    this.quality *= 0.72
    this.resize(this.w, this.h)
  }

  has(key: string) {
    return this.slots.get(key)?.ready ?? false
  }

  /**
   * Espera a placa terminar de compilar. Perguntar o resultado antes da hora
   * travava a página até ela acabar (engasgo ao escolher o Flex).
   */
  private async compiled() {
    const { gl } = this
    const ext = gl.getExtension('KHR_parallel_shader_compile')
    const { p } = this.program
    while (ext && !this.lost && !gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR))
      await new Promise((done) => window.setTimeout(done, 16))
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) this.lost = true
  }

  /** Deixa tudo compilado antes de precisar (o canvas ainda escondido). */
  async warm() {
    await (this.ready ??= this.compiled())
    if (this.slots.size) return // já está em uso
    const card = { key: '', x: 0, w: 8, h: 8, alpha: 1 }
    this.draw([card, { ...card, x: 40 }], 1, 8, 8, 200)
  }

  /**
   * Manda a foto para a placa de vídeo, uma por vez. A foto vem como arquivo
   * (do cache do navegador): assim ela é aberta e reduzida fora da página.
   * Partindo do <img>, isso travava a tela uns 80 ms por foto.
   */
  load(key: string, src: string, size: { w: number; h: number }) {
    if (this.lost || this.slots.has(key)) return this.queue
    const slot: Slot = { tex: this.texture(), ready: false }
    this.slots.set(key, slot)
    this.queue = this.queue.then(() => this.send(key, slot, src, size))
    return this.queue
  }

  private async send(key: string, slot: Slot, src: string, size: { w: number; h: number }) {
    if (this.slots.get(key) !== slot) return
    const { gl } = this
    try {
      await (this.ready ??= this.compiled())
      const file = await fetch(src)
      if (!file.ok) throw new Error('foto')
      // do tamanho em que ela aparece com a janela cheia, sem passar do limite
      const shown = window.screen.height * 0.68 * Math.min(window.devicePixelRatio || 1, 2)
      const h = Math.round(Math.min(TEXTURE_H, size.h, Math.max(512, shown)))
      const bitmap = await createImageBitmap(await file.blob(), {
        resizeHeight: h,
        resizeWidth: Math.round((size.w * h) / size.h),
        resizeQuality: 'medium',
        imageOrientation: 'flipY',
      })
      if (this.lost || this.slots.get(key) !== slot) return bitmap.close()
      gl.bindTexture(gl.TEXTURE_2D, slot.tex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap)
      bitmap.close()
      slot.ready = true
    } catch {
      this.slots.delete(key) // sem internet, sem permissão ou sem suporte
      gl.deleteTexture(slot.tex)
    }
    // a próxima foto só no quadro seguinte
    await new Promise((done) => window.setTimeout(done, 16))
  }

  /** Solta as fotos que não estão em `keep`, se já houver muitas. */
  trim(keep: Set<string>) {
    for (const [key, slot] of this.slots) {
      if (this.slots.size <= MAX_TEXTURES) return
      if (keep.has(key)) continue
      this.gl.deleteTexture(slot.tex)
      this.slots.delete(key)
    }
  }

  /**
   * Desenha as fotos (x a partir do centro). `strength`: 0 = fita reta, 1 =
   * torcida; `flow`: quanto ela torce (px); `hold`: meia largura que não torce.
   */
  draw(cards: RibbonCard[], strength: number, flow: number, hold: number, lensW: number) {
    if (this.lost || !this.w) return
    const { gl, w, h, dpr, canvas } = this
    const { p, u } = this.program
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.useProgram(p)
    const halfW = lensW * 0.37
    const halfH = lensW * 0.59
    const inner = 0.19 * (halfW + halfH)
    gl.uniform2f(u('uResolution'), w, h)
    gl.uniform1f(u('uDpr'), dpr)
    gl.uniform1f(u('uRadius'), 12)
    gl.uniform2f(u('uHalf'), halfW, halfH)
    gl.uniform1f(u('uAngle'), (62 * Math.PI) / 180)
    gl.uniform1f(u('uInner'), inner)
    gl.uniform1f(u('uOuter'), inner * 1.6)
    gl.uniform1f(u('uDispersion'), 0.09)
    gl.uniform1f(u('uHold'), hold)
    const bend = flow * strength
    for (const c of cards) {
      const reach = Math.abs(c.x) + c.w / 2
      if (c.alpha < 0.004 || Math.abs(c.x) - c.w / 2 > w / 2 + bend * 0.2) continue
      const slot = this.slots.get(c.key)
      gl.bindTexture(gl.TEXTURE_2D, slot?.ready ? slot.tex : this.blank)
      gl.uniform4f(u('uRect'), w / 2 + c.x, h / 2, c.w, c.h)
      // a que não chega na parte torcida não precisa de folga nem de conta
      const flat = reach <= hold
      gl.uniform1f(u('uFlow'), flat ? 0 : bend)
      // à direita a fita sobe, à esquerda desce; a do meio vai para os dois lados
      const bow = 1 + bend * 1.05
      const little = 1 + bend * 0.2
      const up = c.x + c.w / 2 > hold ? bow : little
      const down = c.x - c.w / 2 < -hold ? bow : little
      gl.uniform3f(u('uPad'), flat ? 1 : little, flat ? 1 : up, flat ? 1 : down)
      gl.uniform1f(u('uAlpha'), c.alpha)
      gl.uniform1f(u('uReady'), slot?.ready ? 1 : 0)
      // a foto corre um pouco dentro da moldura (profundidade); na frente, zero
      const far = Math.min(1, Math.abs(c.x) / c.w)
      gl.uniform1f(u('uZoom'), 1 + 0.08 * far * far * (3 - 2 * far))
      gl.uniform1f(u('uShift'), Math.max(-1, Math.min(1, c.x / (w * 0.6))))
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
  }

  destroy() {
    this.lost = true
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
