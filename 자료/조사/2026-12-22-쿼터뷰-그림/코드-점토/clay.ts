import * as THREE from 'three'
import { rng } from './sdf'

/** 손자국과 결: 이어 붙는 높이 그림 → 기울기(RG) · 높이(B) */
export function printTexture(n = 1024) {
  const h = new Float32Array(n * n), R = rng(4), W = (v: number) => ((v % n) + n) % n
  const grid = (g: number, s: number) => { const r = rng(s), a = Float32Array.from({ length: g * g }, () => r()), f = (t: number) => t * t * (3 - 2 * t); return (x: number, y: number) => { const X = (x / n) * g, Y = (y / n) * g, i = Math.floor(X), j = Math.floor(Y), u = f(X - i), v = f(Y - j), A = (p: number, q: number) => a[(((q % g) + g) % g) * g + (((p % g) + g) % g)]!; return (A(i, j) * (1 - u) + A(i + 1, j) * u) * (1 - v) + (A(i, j + 1) * (1 - u) + A(i + 1, j + 1) * u) * v } }
  const g1 = grid(5, 1), g2 = grid(13, 2), g3 = grid(40, 3), g4 = grid(170, 4), g5 = grid(420, 5)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = g1(x, y) * 12 + g2(x, y) * 9 + g3(x, y) * 4.2 + g4(x, y) * 0.8 + g5(x, y) * 0.4
  for (let k = 0; k < 15; k++) { const cx = R() * n, cy = R() * n, a = R() * 6.28, rx = 44 + R() * 20, ry = rx * 1.35, ca = Math.cos(a), sa = Math.sin(a), ox = (R() - 0.5) * 30, r = Math.ceil(ry * 1.2), st = 0.55 + R() * 0.45
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const u = i * ca + j * sa, v = -i * sa + j * ca, e = Math.hypot(u / rx, v / ry); if (e > 1.15) continue; const m = Math.max(0, Math.min(1, (1.1 - e) * 3.2)), d = Math.hypot(u - ox, (v + 14) * (v > -14 ? 0.62 : 1.1)) + Math.sin(u * 0.05 + k) * 6 + Math.sin(v * 0.07) * 5 + (g3(cx + i, cy + j) - 0.5) * 9
      const p = W(Math.round(cy + j)) * n + W(Math.round(cx + i)); h[p] = h[p]! - m * 2.2 * (1 - e * e * 0.6) + Math.sin(d * 0.62) * 0.42 * m * st * Math.max(0, g2(cx + i, cy + j) * 2.6 - 0.75) } }
  for (let k = 0; k < 26; k++) { let x = R() * n, y = R() * n, a = R() * 6.28; const L = 60 + R() * 160; for (let t = 0; t < L; t++) { x += Math.cos(a); y += Math.sin(a); a += (R() - 0.5) * 0.05; const w = Math.sin((t / L) * Math.PI); for (let q = -3; q <= 3; q++) { const p = W(Math.round(y + Math.cos(a) * q)) * n + W(Math.round(x - Math.sin(a) * q)); h[p] = h[p]! - 0.35 * w * Math.exp(-q * q * 0.35) } } }
  const d = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const p = y * n + x, X = h[y * n + W(x + 1)]! - h[y * n + W(x - 1)]!, Y = h[W(y + 1) * n + x]! - h[W(y - 1) * n + x]!; d[p * 4] = Math.max(0, Math.min(255, 127.5 + X * 90)); d[p * 4 + 1] = Math.max(0, Math.min(255, 127.5 + Y * 90)); d[p * 4 + 2] = Math.max(0, Math.min(255, h[p]! * 9.5)); d[p * 4 + 3] = 255 }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t
}

export const NL = 30
const VERT = /* glsl */ `
#ifdef GROUND
attribute vec4 gnd; varying vec4 vG;
#else
attribute vec3 col; attribute vec4 dat; attribute vec4 iTint; attribute vec2 iFx;
#endif
varying vec3 vW, vN, vO, vC; varying vec4 vD; varying vec2 vF;
void main(){
#ifdef GROUND
  vec4 w = vec4(position, 1.); vN = normal; vO = position; vC = vec3(1.); vD = vec4(gnd.w, 0., 0., .3); vF = vec2(0.); vG = gnd;
#else
  vec4 w = instanceMatrix * vec4(position, 1.); vN = normalize(mat3(instanceMatrix) * normal); float s = length(instanceMatrix[0].xyz);
  vO = position * s + vec3(iTint.w * 3.7, iTint.w * 1.3, iTint.w * 5.1); vC = col * iTint.rgb; vD = dat; vF = iFx;
#endif
  vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`
const DEPTH_FRAG = /* glsl */ `
varying vec3 vW, vN; uniform mat4 uView; layout(location=0) out highp vec4 o; void main(){ vec4 v = uView * vec4(vW, 1.); o = vec4(normalize(mat3(uView) * vN), -v.z); }`
const FRAG = /* glsl */ `
precision highp sampler2D;
varying vec3 vW, vN, vO, vC; varying vec4 vD; varying vec2 vF;
#ifdef GROUND
varying vec4 vG;
#endif
uniform sampler2D tPrint, tAO, tSh; uniform vec2 uRes; uniform vec3 uV, uL, uKey, uSky, uGnd, uRimD, uRim, uFillD, uFill; uniform mat4 uShM; uniform vec2 uShS; uniform float uBump, uExpo;
uniform vec4 uLp[${NL}]; uniform vec4 uLc[${NL}]; uniform int uNL;
layout(location=0) out highp vec4 outC;
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float shadow(vec3 p, vec3 n){ vec4 q = uShM * vec4(p + n * .035, 1.); vec3 c = q.xyz * .5 + .5; if (c.x < 0. || c.y < 0. || c.x > 1. || c.y > 1.) return 1.;
  float a0 = ign(gl_FragCoord.xy) * 6.2832, zr = uShS.y, b = 0., nb = 0.; float px = uShS.x;
  for (int i = 0; i < 12; i++){ float r = sqrt((float(i) + .5) / 12.), a = a0 + float(i) * 2.39996; float z = texture(tSh, c.xy + vec2(cos(a), sin(a)) * r * px * .55).r; if (z < c.z - .0008){ b += z; nb += 1.; } }
  if (nb < .5) return 1.; float w = clamp((c.z - b / nb) * zr * .22, .045, .5) * px, s = 0.;
  for (int i = 0; i < 26; i++){ float r = sqrt((float(i) + .5) / 26.), a = a0 + 1.3 + float(i) * 2.39996; s += step(c.z - .0008 - r * w * .35, textureLod(tSh, c.xy + vec2(cos(a), sin(a)) * r * w, 0.).r); }
  return s / 26.; }
vec3 bump(vec3 N, vec3 p, float k, out float hh){ vec3 w = pow(abs(N), vec3(4.)); w /= w.x + w.y + w.z; vec3 a = texture(tPrint, p.zy).xyz, b = texture(tPrint, p.xz + .37).xyz, c = texture(tPrint, p.xy + .71).xyz; hh = a.z * w.x + b.z * w.y + c.z * w.z;
  a.xy = a.xy * 2. - 1.; b.xy = b.xy * 2. - 1.; c.xy = c.xy * 2. - 1.; vec3 g = vec3(0., a.y, a.x) * w.x + vec3(b.x, 0., b.y) * w.y + vec3(c.x, c.y, 0.) * w.z; return normalize(N - (g - N * dot(g, N)) * k); }
vec3 studio(vec3 r){ float t = r.y * .5 + .5; vec3 c = mix(vec3(.10, .07, .16), vec3(.42, .46, .72), smoothstep(.3, .95, t)); c += vec3(3.2, 2.9, 2.4) * smoothstep(.86, .95, dot(r, normalize(vec3(.45, .8, .5)))); c += vec3(1.5, 1.2, .9) * smoothstep(.8, .97, dot(r, normalize(vec3(-.75, .3, .6)))); c += vec3(1.6, .8, .3) * smoothstep(.12, .0, abs(r.y + .12)) * .5; return c; }
void main(){
  vec3 N0 = normalize(vN), V = uV; if (dot(N0, V) < 0.) N0 = normalize(N0 - 1.02 * V * dot(N0, V)); float hh; vec3 alb = vC; float vao = vD.x, trans = vD.y, glow = vD.z, gloss = min(vD.w, 1.), metal = clamp(vD.w - 1., 0., 1.); vec3 N;
#ifdef GROUND
  // vG: x 길 가운데에서 떨어진 정도(1이 가장자리), y 이끼, z 벼랑 가까움, w 그늘
  N = bump(N0, vO * .47, uBump * .9, hh); float h2; N = bump(N, vO.zyx * 1.13 + vO * .31 + 3.3, uBump * .3, h2);
  float n1 = texture(tPrint, vO.xz * .045).z, n2 = texture(tPrint, vO.zx * .11 + .3).z, e = vG.x + (n2 - .5) * .22;
  vec3 g1 = vec3(.021, .058, .100), g2 = vec3(.028, .080, .100), g3 = vec3(.024, .045, .112);
  vec3 g = mix(g1, g2, smoothstep(.42, .6, vG.y + (n1 - .5) * .5)); g = mix(g, g3, smoothstep(.52, .7, n1 + (n2 - .5) * .4 - vG.y * .25)); g *= .86 + .3 * h2;
  vec3 r1 = vec3(.150, .104, .118), r2 = vec3(.112, .080, .108); vec3 road = mix(r2, r1, smoothstep(.35, .62, n2 + (hh - .5) * .5)); road *= .9 + .2 * h2; float rm = 1. - smoothstep(.97, 1.03, e); alb = mix(g, road, rm); alb *= 1. - .3 * smoothstep(.12, .0, abs(e - 1.02));
  alb = mix(alb, vec3(.12, .11, .24) * (.8 + .4 * h2), vG.z); gloss = .22;
#else
  N = bump(N0, vO * .62, uBump * (glow > .5 ? .45 : 1.), hh); alb *= .93 + .16 * hh;
#endif
  float sao = texture(tAO, gl_FragCoord.xy / uRes).r, ao = vao * mix(sao, 1., min(1., glow * .8)); vec3 aoc = pow(vec3(ao), 1. - alb * .55);
  float sh = shadow(vW, N0), nl = dot(N, uL), w = .22 + trans * .3; float df = clamp((nl + w) / (1. + w), 0., 1.); df *= mix(1., df, .35);
  vec3 sat = pow(max(alb, 1e-4), vec3(.72)); vec3 soft = mix(sat * vec3(1.12, .96, .92), alb, smoothstep(.05, .7, df)); // 그늘 경계에 속색이 비친다
  float sh2 = mix(sh, 1., trans * .22); vec3 c = soft * uKey * df * sh2 * mix(1., ao, .7);
  float hemi = N.y * .5 + .5; c += alb * mix(uGnd, uSky, hemi) * aoc; c += alb * uFill * pow(clamp(dot(N, uFillD) * .5 + .5, 0., 1.), 1.6) * aoc;
  float ndv = clamp(dot(N, V), 0., 1.), fr = pow(1. - ndv, 4.); float rim = pow(clamp(dot(N, uRimD), 0., 1.), 1.5) * (.35 + .65 * pow(1. - ndv, 1.5)); c += (alb * .8 + .1) * uRim * rim * ao;
  vec3 H = normalize(uL + V); float nh = clamp(dot(N, H), 0., 1.); float sp = pow(nh, mix(7., 30., gloss)) * mix(.015, .2, gloss * gloss) + pow(nh, 5.) * .03 * step(.05, gloss); c += uKey * sp * sh * smoothstep(-.05, .25, nl) * mix(vec3(1.), sat, .35);
  vec3 Hs = normalize(uFillD + vec3(0., .9, 0.) + V); c += uSky * (pow(clamp(dot(N, Hs), 0., 1.), 14.) * .22 * gloss + fr * .16 * step(.05, gloss)) * ao;
  c += alb * trans * uKey * .3 * pow(clamp(dot(-V, normalize(uL + N * .35)), 0., 1.), 2.); // 뒤에서 드는 빛
  for (int i = 0; i < uNL; i++){ vec3 d = uLp[i].xyz - vW; float R = uLp[i].w, l2 = dot(d, d); if (l2 > R * R) continue; float l = sqrt(l2), f = 1. - l2 / (R * R); vec3 L = d / max(l, 1e-3); float at = f * f / (l2 + .55); float q = dot(N, L), wr = uLc[i].w > .5 ? .7 : .3 + trans * .4; float k = clamp((q + wr) / (1. + wr), 0., 1.); vec3 hv = normalize(L + V); c += uLc[i].rgb * at * (soft * k * k + sat * trans * .18 + pow(clamp(dot(N, hv), 0., 1.), 24.) * .22 * gloss) * mix(ao, 1., .25); }
  c += (sat * .7 + vec3(.3, .27, .2)) * vF.y * pow(1. - ndv, 2.2) * smoothstep(-.35, .5, N.y) * ao;
  if (metal > .5){ vec3 Rf = reflect(-V, normalize(mix(N0, N, .6))); vec3 m = alb * studio(Rf) * mix(.45, 1., sh) * mix(ao, 1., .3) * 1.15 + alb * alb * .25; c = mix(c, m, .82); }
  c += alb * vF.x * (.55 + .45 * ndv) * mix(ao, 1., .3); c += alb * glow * (.62 + .6 * ndv * ndv) + sat * glow * fr * .5;
  outC = vec4(max(c, 0.), 1.); }`

const FS = `varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }`
const quad = new THREE.PlaneGeometry(2, 2)
const pass = (frag: string, uniforms: Record<string, any>, defines = {}) => { const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FS, fragmentShader: `precision highp float; precision highp sampler2D; varying vec2 v; layout(location=0) out highp vec4 o; ${frag}`, uniforms, defines, depthTest: false, depthWrite: false }); const s = new THREE.Scene(); s.add(Object.assign(new THREE.Mesh(quad, m), { frustumCulled: false })); return { m, s, u: m.uniforms } }
const U = (value: any = null) => ({ value })

export const uni = { tPrint: U(), tAO: U(), tSh: U(), uRes: U(new THREE.Vector2()), uV: U(new THREE.Vector3()), uL: U(new THREE.Vector3()), uKey: U(new THREE.Color()), uSky: U(new THREE.Color()), uGnd: U(new THREE.Color()), uRimD: U(new THREE.Vector3()), uRim: U(new THREE.Color()), uFillD: U(new THREE.Vector3()), uFill: U(new THREE.Color()), uShM: U(new THREE.Matrix4()), uShS: U(new THREE.Vector2()), uBump: U(0.42), uExpo: U(1), uLp: U(Array.from({ length: NL }, () => new THREE.Vector4())), uLc: U(Array.from({ length: NL }, () => new THREE.Vector4())), uNL: U(0) }
export const clayMat = (defines: Record<string, any> = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms: uni, defines })
export const jellyMat = () => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, uniforms: uni, transparent: true, depthWrite: true, side: THREE.FrontSide, fragmentShader: `varying vec3 vW, vN, vO, vC; uniform vec3 uV, uL; layout(location=0) out highp vec4 o;
  void main(){ vec3 N = normalize(vN); float nv = clamp(dot(N, uV), 0., 1.), f = pow(1. - nv, 1.7); float sp = pow(clamp(dot(N, normalize(uL + uV)), 0., 1.), 70.), sp2 = pow(clamp(dot(N, normalize(vec3(-.7, .5, .6) + uV)), 0., 1.), 40.); vec3 deep = vec3(.01, .42, .40), rim = vec3(.32, 1.5, 1.25); vec3 c = mix(deep, rim, f) + vC * .28 + vec3(.05, .5, .42) * smoothstep(.55, -.2, N.y) * .8; c += vec3(2.4, 2.6, 2.5) * sp + vec3(.7, 1., .95) * sp2 * .5; o = vec4(c, clamp(.5 + f * .5 + sp, 0., 1.)); }` })
const uView = U(new THREE.Matrix4()), depthMat = (defines = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: `precision highp float; ${DEPTH_FRAG}`, uniforms: { uView }, defines })

export class Studio {
  r: THREE.WebGLRenderer; scene = new THREE.Scene(); fx = new THREE.Scene(); clay = clayMat(); gclay = clayMat({ GROUND: 1 }); dm = depthMat(); gdm = depthMat({ GROUND: 1 })
  g!: THREE.WebGLRenderTarget; ao!: THREE.WebGLRenderTarget; ao2!: THREE.WebGLRenderTarget; hdr!: THREE.WebGLRenderTarget; res!: THREE.WebGLRenderTarget; dof!: THREE.WebGLRenderTarget; mips: THREE.WebGLRenderTarget[] = []; sh: THREE.WebGLRenderTarget; lc = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 120); qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  opt = { ss: 1, dofA: 6, dofB: 12, dofR: 6, focus: 60, bloom: 0.5, expo: 1, vig: 0.3 }
  pAO; pBl; pRes; pDof; pDn; pUp; pOut
  constructor(public w: number, public h: number, ss: number) {
    this.opt.ss = ss; const r = (this.r = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })); r.setPixelRatio(1); r.setSize(w, h); r.autoClear = false; document.body.appendChild(r.domElement); r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping
    const T = (a: number, b: number, o: any = {}) => new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, depthBuffer: false, ...o }), W = w * ss, H = h * ss
    this.g = T(W, H, { type: THREE.FloatType, depthBuffer: true, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter }); this.ao = T(W, H, { type: THREE.UnsignedByteType }); this.ao2 = T(W, H, { type: THREE.UnsignedByteType }); this.hdr = T(W, H, { depthBuffer: true }); this.res = T(w, h); this.dof = T(w, h)
    for (let i = 1; i <= 6; i++) this.mips.push(T(Math.max(2, w >> i), Math.max(2, h >> i)))
    this.sh = new THREE.WebGLRenderTarget(4096, 4096, { depthBuffer: true, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter }); this.sh.depthTexture = new THREE.DepthTexture(4096, 4096, THREE.UnsignedIntType)
    // 화면 공간 그늘: 직교 카메라라 깊이가 그대로 거리다
    this.pAO = pass(`uniform sampler2D t; uniform vec2 px; uniform float ppu; float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
      void main(){ vec4 c = texture(t, v); if (c.w > 900. || c.w == 0.) { o = vec4(1.); return; } float a0 = ign(gl_FragCoord.xy), s = 0.; vec3 n = c.xyz;
        for (int i = 0; i < 8; i++){ float a = (float(i) + a0) * .7854; vec2 d = vec2(cos(a), sin(a)); float best = 0.; for (int j = 1; j <= 5; j++){ float r = (float(j) - .5 + fract(a0 * 7.3 + float(i) * .618) * .6) / 5.; r = r * r * .85 + .02; vec2 q = d * r; float z = textureLod(t, v + q * ppu * px, 0.).w; vec3 e = vec3(q, c.w - z); float l = length(e); float k = max(0., dot(e / l, n) - .12) * smoothstep(1.15, .2, l); best = max(best, k); } s += best; }
        o = vec4(vec3(clamp(1. - s / 8. * 1.6, 0., 1.)), 1.); }`, { t: U(), px: U(new THREE.Vector2(1 / W, 1 / H)), ppu: U(100) })
    this.pBl = pass(`uniform sampler2D t, g; uniform vec2 d; void main(){ vec4 c = texture(g, v); float s = 0., w = 0.; for (int i = -4; i <= 4; i++){ vec2 q = v + d * float(i); vec4 e = texture(g, q); float k = exp(-float(i * i) * .09) * step(abs(e.w - c.w), .12) * pow(max(0., dot(e.xyz, c.xyz)), 4.) + 1e-4; s += texture(t, q).r * k; w += k; } o = vec4(vec3(s / w), 1.); }`, { t: U(), g: U(), d: U(new THREE.Vector2()) })
    this.pRes = pass(`uniform sampler2D t; uniform vec2 px; void main(){ ${ss > 1 ? `vec3 s = vec3(0.); float w = 0.; for (int j = 0; j < ${ss}; j++) for (int i = 0; i < ${ss}; i++){ vec3 c = texelFetch(t, ivec2(gl_FragCoord.xy) * ${ss} + ivec2(i, j), 0).rgb; float k = 1. / (1. + max(c.r, max(c.g, c.b))); s += c * k; w += k; } o = vec4(s / w, 1.);` : 'o = texture(t, v);'} }`, { t: U(), px: U(new THREE.Vector2(1 / W, 1 / H)) })
    this.pDof = pass(`uniform sampler2D t, g; uniform vec2 px; uniform float f, a, b, r; float coc(vec2 q){ return smoothstep(a, b, abs(texture(g, q).w - f)) * r; } void main(){ float c = coc(v); vec3 s = texture(t, v).rgb; float w = 1.; if (c > .4) for (int i = 0; i < 48; i++){ float q = sqrt((float(i) + .5) / 48.), an = float(i) * 2.39996; vec2 p = v + vec2(cos(an), sin(an)) * q * c * px; float k = clamp(coc(p) - q * c * .6 + 1., 0., 1.); vec3 e = texture(t, p).rgb; k *= 1. + .5 * min(4., max(e.r, max(e.g, e.b))); s += e * k; w += k; } o = vec4(s / w, 1.); }`, { t: U(), g: U(), px: U(new THREE.Vector2(1 / w, 1 / h)), f: U(60), a: U(6), b: U(12), r: U(6) })
    this.pDn = pass(`uniform sampler2D t; uniform vec2 px; uniform float first; void main(){ vec3 s = vec3(0.); float w = 0.; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){ vec3 c = texture(t, v + vec2(i, j) * px * 1.2).rgb; float k = (i == 0 ? 2. : 1.) * (j == 0 ? 2. : 1.); if (first > .5){ float m = max(c.r, max(c.g, c.b)); c *= smoothstep(1.3, 3.2, m); c = min(c, vec3(8.)); } s += c * k; w += k; } o = vec4(s / w, 1.); }`, { t: U(), px: U(new THREE.Vector2()), first: U(0) })
    this.pUp = pass(`uniform sampler2D t; uniform vec2 px; void main(){ vec3 s = vec3(0.); for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) s += texture(t, v + vec2(i, j) * px).rgb * (i == 0 ? 2. : 1.) * (j == 0 ? 2. : 1.); o = vec4(s / 16. * .85, 1.); }`, { t: U(), px: U(new THREE.Vector2()) }); this.pUp.m.blending = THREE.AdditiveBlending; this.pUp.m.transparent = true
    this.pOut = pass(`uniform sampler2D t, b; uniform float k, e, vig, asp; float h(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
      vec3 tm(vec3 x){ float m = max(x.r, max(x.g, x.b)); vec3 a = (x * (2.35 * x + .09)) / (x * (2.2 * x + .62) + .16); float l = dot(a, vec3(.3, .59, .11)); return clamp(mix(vec3(l), a, 1.06), 0., 1.); }
      void main(){ vec3 c = texture(t, v).rgb + texture(b, v).rgb * k; vec2 q = v - .5; c *= 1. - vig * smoothstep(.12, .62, dot(q, q) * 1.35); c = tm(c * e); c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); c += vec3(.012, .006, .024) * (1. - c); c += (h(gl_FragCoord.xy) - .5) / 220.; o = vec4(c, 1.); }`, { t: U(), b: U(), k: U(0.5), e: U(1), vig: U(0.3), asp: U(w / h) })
  }
  run(p: { s: THREE.Scene }, t: THREE.WebGLRenderTarget | null) { this.r.setRenderTarget(t); this.r.render(p.s, this.qc) }
  swap(on: boolean) { this.scene.traverse((o: any) => { if (o.isMesh) o.material = on ? (o.userData.g ? this.gdm : this.dm) : o.userData.g ? this.gclay : this.clay }) }
  render(cam: THREE.OrthographicCamera, ext: [number, number]) {
    const { r, opt } = this, W = this.w * opt.ss, H = this.h * opt.ss, L = uni.uL.value as THREE.Vector3, lc = this.lc
    this.swap(true); const e = Math.max(...ext); Object.assign(lc, { left: -e, right: e, top: e, bottom: -e }); lc.position.copy(L).multiplyScalar(60); lc.lookAt(0, 0, 0); lc.updateProjectionMatrix(); lc.updateMatrixWorld(); uni.uShM.value.multiplyMatrices(lc.projectionMatrix, lc.matrixWorldInverse); uni.uShS.value.set(1 / (2 * e), 119)
    uView.value.copy(lc.matrixWorldInverse); r.setRenderTarget(this.sh); r.setClearColor(0xffffff, 1); r.clear(); const small = this.scene.children.filter((o) => /^(grass|flower|pebble|fly|ring|bullet)/.test(o.name)); small.forEach((o) => (o.visible = false)); r.render(this.scene, lc); small.forEach((o) => (o.visible = true))
    uView.value.copy(cam.matrixWorldInverse); r.setRenderTarget(this.g); r.setClearColor(0, 0); r.clear(); r.render(this.scene, cam); this.swap(false)
    const ppu = (H / (cam.top - cam.bottom)) * cam.zoom; this.pAO.u.t!.value = this.g.texture; this.pAO.u.ppu!.value = ppu; this.run(this.pAO, this.ao)
    for (const [a, b, x, y] of [[this.ao, this.ao2, 1, 0], [this.ao2, this.ao, 0, 1]] as const) { this.pBl.u.t!.value = a.texture; this.pBl.u.g!.value = this.g.texture; this.pBl.u.d!.value.set((x * opt.ss) / W, (y * opt.ss) / H); this.run(this.pBl, b) }
    uni.tAO.value = this.ao.texture; uni.tSh.value = this.sh.depthTexture; uni.uRes.value.set(W, H); cam.getWorldDirection(uni.uV.value).negate()
    r.setRenderTarget(this.hdr); r.setClearColor(0x060a18, 1); r.clear(); r.render(this.scene, cam); r.render(this.fx, cam)
    this.pRes.u.t!.value = this.hdr.texture; this.run(this.pRes, this.res)
    const D = this.pDof.u; D.t!.value = this.res.texture; D.g!.value = this.g.texture; D.f!.value = opt.focus; D.a!.value = opt.dofA; D.b!.value = opt.dofB; D.r!.value = opt.dofR; this.run(this.pDof, this.dof)
    let src = this.dof; this.mips.forEach((m, i) => { this.pDn.u.t!.value = src.texture; this.pDn.u.px!.value.set(1 / src.width, 1 / src.height); this.pDn.u.first!.value = i ? 0 : 1; this.run(this.pDn, m); src = m })
    for (let i = this.mips.length - 1; i > 0; i--) { const a = this.mips[i]!; this.pUp.u.t!.value = a.texture; this.pUp.u.px!.value.set(1 / a.width, 1 / a.height); this.run(this.pUp, this.mips[i - 1]!) }
    const O = this.pOut.u; O.t!.value = this.dof.texture; O.b!.value = this.mips[0]!.texture; O.k!.value = opt.bloom; O.e!.value = opt.expo; O.vig!.value = opt.vig; this.run(this.pOut, null)
  }
}

// ── 모델을 일꾼들에게 나눠 빚게 한다
export async function bakeAll(keys: string[], q: number) {
  const out = new Map<string, THREE.BufferGeometry>(), queue = [...keys], ms: Record<string, number> = {}, n = Math.min(10, keys.length)
  await Promise.all(Array.from({ length: n }, () => new Promise<void>((ok, no) => { const w = new Worker(new URL('./bake.ts', import.meta.url), { type: 'module' }), next = () => { const k = queue.shift(); if (!k) { w.terminate(); ok() } else w.postMessage({ key: k, q }) }
    w.onerror = (e) => no(new Error('bake ' + e.message + ' ' + e.filename + ':' + e.lineno)); w.onmessage = (e) => { const { key, o, ms: t } = e.data, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(o.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(o.N, 3)); g.setAttribute('col', new THREE.BufferAttribute(o.C, 3)); g.setAttribute('dat', new THREE.BufferAttribute(o.D, 4)); g.setIndex(new THREE.BufferAttribute(o.I, 1)); out.set(key, g); ms[key] = Math.round(t); next() }; next() })))
  return { geo: out, ms }
}
export type Put = { key: string; p: THREE.Vector3; yaw?: number; s?: number; tint?: [number, number, number]; fill?: number; rim?: number; tilt?: [number, number] }
export function place(st: Studio, geo: Map<string, THREE.BufferGeometry>, puts: Put[], mat: THREE.Material = st.clay, scene = st.scene) {
  const by = new Map<string, Put[]>(); for (const p of puts) { if (!by.has(p.key)) by.set(p.key, []); by.get(p.key)!.push(p) } const o = new THREE.Object3D(); let n = 0; o.rotation.order = 'YXZ'
  for (const [k, l] of by) { const g = geo.get(k)!.clone(), m = new THREE.InstancedMesh(g, mat, l.length), t = new Float32Array(l.length * 4), f = new Float32Array(l.length * 2)
    l.forEach((p, i) => { o.position.copy(p.p); o.rotation.set(p.tilt?.[0] ?? 0, p.yaw ?? 0, p.tilt?.[1] ?? 0); o.scale.setScalar(p.s ?? 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); const c = p.tint ?? [1, 1, 1]; t.set([c[0], c[1], c[2], (n = (n + 0.618) % 1)], i * 4); f.set([p.fill ?? 0, p.rim ?? 0], i * 2) })
    g.setAttribute('iTint', new THREE.InstancedBufferAttribute(t, 4)); g.setAttribute('iFx', new THREE.InstancedBufferAttribute(f, 2)); m.frustumCulled = false; m.name = k; scene.add(m) }
}
