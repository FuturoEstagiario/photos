// Desenho do layout Flex: o Flex Carousel do React Bits (https://reactbits.dev,
// David Haz, licença MIT + Commons Clause), portado para WebGL 2 puro (sem ogl).
//
// Em dois passos: 1) as fotos lado a lado numa imagem; 2) essa imagem na tela,
// torcida para cima/baixo fora de uma "lente" inclinada, com as cores se
// separando na dobra. Diferente do original, a largura da foto da frente nunca
// torce: parada, ela é a foto de verdade da página, no mesmo lugar.
//
// Só desenha quando algo muda: com as fotos paradas não gasta nada.

export type RibbonCard = { key: string; x: number; w: number; h: number; alpha: number }

const CARD_VS = `#version 300 es
in vec2 position;
uniform vec4 uRect;
uniform vec2 uResolution;
out vec2 vLocal;
void main() {
  vLocal = position * 0.5 * uRect.zw;
  vec2 px = uRect.xy + vLocal;
  gl_Position = vec4(px.x / uResolution.x * 2.0 - 1.0, 1.0 - px.y / uResolution.y * 2.0, 0.0, 1.0);
}`

const CARD_FS = `#version 300 es
precision highp float;
uniform sampler2D tMap;
uniform vec2 uSize;
uniform float uRadius, uAlpha, uReady, uShift, uZoom, uDpr;
in vec2 vLocal;
out vec4 fragColor;
float box(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
void main() {
  float mask = clamp(0.5 - box(vLocal, uSize * 0.5, uRadius) * uDpr, 0.0, 1.0);
  vec2 local = vLocal / uSize + 0.5;
  float scale = 1.0 / uZoom;
  vec2 uv = (vec2(local.x, 1.0 - local.y) - 0.5) * scale + 0.5;
  uv.x += uShift * (1.0 - scale) * 0.5;
  vec3 color = mix(vec3(0.09), texture(tMap, uv).rgb, uReady);
  float a = mask * uAlpha;
  fragColor = vec4(color * a, a);
}`

const LENS_VS = `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`

const TAPS = 8
const LENS_FS = `#version 300 es
precision highp float;
uniform sampler2D tScene;
uniform vec2 uResolution, uHalf;
uniform float uDpr, uAngle, uInner, uOuter, uFlow, uDispersion, uHold;
out vec4 fragColor;
void main() {
  vec2 frag = gl_FragCoord.xy / uDpr;
  vec2 uv = frag / uResolution;
  vec2 rel = frag - uResolution * 0.5;
  // dentro da largura da foto da frente nada torce
  float side = sign(rel.x) * smoothstep(uHold, uHold + uResolution.x * 0.2, abs(rel.x));
  if (side == 0.0 || uFlow == 0.0) { fragColor = texture(tScene, uv); return; }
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
  vec2 shifted = uv + drift / uResolution;
  vec4 color = texture(tScene, shifted);
  vec2 spread = vec2(0.0, side * slope * uFlow) / uResolution * uDispersion;
  float spreadPx = abs(spread.y) * uResolution.y * uDpr;
  if (color.a > 0.002 && spreadPx > 0.25) {
    vec3 sum = vec3(0.0), weight = vec3(0.0);
    for (int i = 0; i < ${TAPS}; i++) {
      float s = (float(i) + 0.5) / float(${TAPS});
      vec4 c = texture(tScene, shifted + spread * (s - 0.5));
      vec3 w = max(1.0 - abs(vec3(s) - vec3(0.15, 0.5, 0.85)) * 2.6, 0.0) * c.a;
      sum += c.rgb * (w / max(c.a, 0.002));
      weight += w;
    }
    vec3 split = mix(color.rgb / color.a, sum / max(weight, vec3(1e-4)), clamp(weight * 2.0, 0.0, 1.0));
    color.rgb = mix(color.rgb, clamp(split, 0.0, 1.0) * color.a, smoothstep(0.25, 1.5, spreadPx));
  }
  fragColor = color;
}`

const PIXEL_BUDGET = 2.2e6 // no máximo ~2 milhões de pixels por quadro
const TEXTURE_H = 1024
const MAX_TEXTURES = 16

type Slot = { tex: WebGLTexture; ready: boolean }

export class FlexRibbon {
  readonly canvas: HTMLCanvasElement
  private gl: WebGL2RenderingContext
  private card: { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null }
  private lens: { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null }
  private scene: WebGLTexture
  private fbo: WebGLFramebuffer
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
    this.card = program(CARD_VS, CARD_FS)
    this.lens = program(LENS_VS, LENS_FS)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    this.scene = this.texture()
    this.fbo = gl.createFramebuffer()!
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
    const { gl, canvas } = this
    canvas.width = Math.max(2, Math.round(w * dpr))
    canvas.height = Math.max(2, Math.round(h * dpr))
    gl.bindTexture(gl.TEXTURE_2D, this.scene)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      canvas.width,
      canvas.height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    )
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.scene, 0)
  }

  /**
   * Chamado a cada quadro em movimento com o tempo dele (s). Se o aparelho não
   * acompanha, desenha com menos resolução (até a metade) em vez de travar.
   */
  pace(dt: number) {
    this.slow = dt > 0.026 ? this.slow + 1 : Math.max(0, this.slow - 1)
    if (this.slow < 12 || this.quality < 0.55) return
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
    const programs = [this.card.p, this.lens.p]
    while (
      ext &&
      !this.lost &&
      !programs.every((p) => gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR))
    )
      await new Promise((done) => window.setTimeout(done, 16))
    if (!programs.every((p) => gl.getProgramParameter(p, gl.LINK_STATUS))) this.lost = true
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
      // do tamanho em que ela aparece (com folga), sem passar do limite
      const shown = this.h * Math.min(window.devicePixelRatio || 1, 2)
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
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      gl.generateMipmap(gl.TEXTURE_2D)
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
    const { gl, w, h, dpr, card, lens, canvas } = this
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(0, 0, 0, 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.useProgram(card.p)
    gl.uniform2f(card.u('uResolution'), w, h)
    gl.uniform1f(card.u('uDpr'), dpr)
    gl.uniform1f(card.u('uRadius'), 12)
    for (const c of cards) {
      if (c.alpha < 0.004 || Math.abs(c.x) - c.w / 2 > w / 2) continue
      const slot = this.slots.get(c.key)
      gl.bindTexture(gl.TEXTURE_2D, slot?.ready ? slot.tex : this.blank)
      gl.uniform4f(card.u('uRect'), w / 2 + c.x, h / 2, c.w + 2, c.h + 2)
      gl.uniform2f(card.u('uSize'), c.w, c.h)
      gl.uniform1f(card.u('uAlpha'), c.alpha)
      gl.uniform1f(card.u('uReady'), slot?.ready ? 1 : 0)
      // a foto corre um pouco dentro da moldura (profundidade); na frente, zero
      const far = Math.min(1, Math.abs(c.x) / c.w)
      gl.uniform1f(card.u('uZoom'), 1 + 0.08 * far * far * (3 - 2 * far))
      gl.uniform1f(card.u('uShift'), Math.max(-1, Math.min(1, c.x / (w * 0.6))))
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.useProgram(lens.p)
    gl.bindTexture(gl.TEXTURE_2D, this.scene)
    const halfW = lensW * 0.37
    const halfH = lensW * 0.59
    const inner = 0.19 * (halfW + halfH)
    gl.uniform2f(lens.u('uResolution'), w, h)
    gl.uniform1f(lens.u('uDpr'), dpr)
    gl.uniform2f(lens.u('uHalf'), halfW, halfH)
    gl.uniform1f(lens.u('uAngle'), (62 * Math.PI) / 180)
    gl.uniform1f(lens.u('uInner'), inner)
    gl.uniform1f(lens.u('uOuter'), inner * 1.6)
    gl.uniform1f(lens.u('uFlow'), flow * strength)
    gl.uniform1f(lens.u('uDispersion'), 0.09)
    gl.uniform1f(lens.u('uHold'), hold)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  destroy() {
    this.lost = true
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
