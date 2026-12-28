import * as THREE from 'three'

import { addBones } from './hero'
import type { Baked } from './models/clay'
import { rng } from './models/clay'
import type { Quality } from './quality'
import { EXTRAS } from './rig'

/** 밤숲 그리기: 그림자 → 장면(HDR) → 번짐 → 화면. 무엇을 어디에 둘지는 모른다 (land.ts · foes.ts 가 묶음을 채운다) */

const PITCH = THREE.MathUtils.degToRad(35)

const light = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k)
/** 주인공을 카메라 쪽으로 당기는 깊이 (미터): 바로 앞에 선 적에게 몸이 묻히지 않는다 */
export const HERO_NEAR = 3
/** 주인공에게 두르는 짙은 테의 굵기 (미터): 밝은 짚이나 유물의 빛 앞에서도 몸이 갈린다 */
export const HULL = 0.075
/** 적에게 두르는 짙은 테의 굵기 (미터): 주인공과 같다. 모델을 한 번 더 그리지 않고, 다 그린 화면에서 적의 둘레를 찾아 긋는다 (finish) */
export const RIM = 0.075
/** 달밤의 빛: 왼쪽 뒤에서 드는 찬 달, 하늘과 땅의 남색, 앞에서 받치는 옅은 빛 */
const uniforms = {
  tGrain: { value: null as THREE.Texture | null },
  tShadow: { value: null as THREE.Texture | null },
  tWalls: { value: null as THREE.Texture | null },
  uWalls: { value: new THREE.Vector4() },
  uShadow: { value: new THREE.Matrix4() },
  uShadowSoft: { value: 0 },
  uView: { value: new THREE.Vector3() },
  uMoonDir: { value: new THREE.Vector3(-0.52, 0.8, -0.16).normalize() },
  uMoon: { value: light(0xd6e2f6, 1.25) },
  uSky: { value: light(0x8aa4c8, 0.42) },
  uGround: { value: light(0x34506e, 0.55) },
  uRimDir: { value: new THREE.Vector3(-0.6, 0.45, -0.66).normalize() },
  uRim: { value: light(0xaed0ff, 1.5) },
  uFrontDir: { value: new THREE.Vector3(0.1, 0.45, 0.88).normalize() },
  uFront: { value: light(0xd8d2c8, 0.75) },
  /** 화면 가운데의 z: 앞뒤 차례(WHO)를 여기서부터 잰다 */
  uMid: { value: 0 },
}

/** 점에서 화소로 건네는 값들. 주인공은 hero.ts 가 이 줄을 찾아 제 것으로 바꾼다 */
const SENT = 'varying vec3 vWorld, vNormal, vLocal, vColor; varying vec4 vData, vMat;'
/** 탈의 모서리나 짚 가닥처럼 가는 면에서는 이 값들이 면 밖으로 튀어, 적이 움직일 때마다 흰 점이 반짝인다: 방향 · 색 · 윤기는 면이 덮은 자리에서 읽는다 */
const STEADY = 'varying vec3 vWorld, vLocal; centroid varying vec3 vNormal, vColor; centroid varying vec4 vData; varying vec4 vMat;'

const VERTEX = /* glsl */ `
${SENT}
#ifdef GROUND
attribute vec2 soil; varying vec2 vSoil;
#else
attribute vec3 col; attribute vec4 dat, mat, tint;
#endif
#ifdef FOE
attribute vec4 piece, sway, act; varying float vFlash, vWho; uniform float uMid;
#endif
#ifdef HULL
uniform float uHull;
#endif
mat3 turn(vec3 k, float a){ float c = cos(a), s = sin(a); vec3 t = (1. - c) * k; return mat3(t.x * k + vec3(c, s * k.z, -s * k.y), t.y * k + vec3(-s * k.z, c, s * k.x), t.z * k + vec3(s * k.y, -s * k.x, c)); }
void main(){
#ifdef GROUND
  vec4 w = vec4(position, 1.); vNormal = normal; vLocal = position; vColor = vec3(1.); vData = vec4(1., 0., 0., .1); vMat = vec4(9., 0., 0., 0.); vSoil = soil;
#else
  vec3 p = position, n = normal;
#ifdef FOE
  // sway: 치맛자락이 끌리는 쪽 x · z, 벌어짐, 펄럭임의 박자 / act: 탈의 돌림 · 기울기, 앞으로 숙임, 쓰러진 뒤 흐른 시간 (서 있으면 하얗게 번쩍이는 세기를 음수로)
  // 쓰러진 뒤에는 sway.x 가 풀리는 버릇이다: 0 사방으로 터짐, 1 바람에 쓸려 감, 2 돌며 흘러내림, 3 덩어리째 무너짐
  vFlash = act.w > 0. ? smoothstep(.14, .02, act.w) : -act.w;
  // 같은 줄에 나란히 선 둘도 갈리게 저마다 조금씩 다르다. 쓰러져 흩어지면 조각이 벌어지는 동안 테가 걷힌다
  // 한 마리 안에서는 어디나 같은 값이지만 flat 으로 건네지 않는다: 윈도우에서는 삼각형마다 흉내를 내느라 내장 그래픽의 한 장이 25 → 45ms가 된다. 대신 알파에 담기는 눈금(1/32)에서 조금 비켜 두어, 건네며 생긴 잔 어긋남에 두 값으로 갈리지 않게 한다
  vWho = (floor((60. + (instanceMatrix[3].z + instanceMatrix[0][3] * .82 - uMid) * .5 + tint.w * .25) * (1. - .85 * smoothstep(.12, .40, act.w)) * 32.) + .25) / 32.;
  if (mat.w > 1.5 && act.w <= 0.) { p.y += max(0., abs(p.x) - .3) * sin(sway.w) * 1.05; }
  else if (act.w <= 0.) {
    if (mat.w > .5) { vec3 c = vec3(0., 1.36, .18); mat3 R = turn(vec3(0., 0., 1.), act.y) * turn(vec3(0., 1., 0.), act.x); p = R * (p - c) + c; n = R * n; }
    else { float t = clamp(1. - p.y / 1.35, 0., 1.); t *= t; p.xz += sway.xy * t * 1.1; p.xz *= 1. + sway.z * t * .9; p.y += (length(sway.xy) * .2 + sway.z * .22 + .12 * sin(atan(p.x, p.z) * 5. + sway.w)) * t; }
    p.z += act.z * pow(clamp(p.y / 1.35, 0., 1.3), 1.5);
  } else if (piece.w < 0.) { p = mix(p, piece.xyz, smoothstep(0., .1, act.w)); }
  else {
    // 풀려 흩어진다: 다발마다 제 가운데를 돌며 바깥으로 튀고, 떨어져 구르다 사그라든다. 탈은 제자리 가까이에 떨어진다
    float t = act.w, a = fract(piece.w * .618), b = fract(piece.w * .377);
    vec2 out2 = normalize(piece.xz + vec2(a - .5, b - .5) * .5);
    float drag = 1. - exp(-2.6 * t); vec3 at = piece.xyz;
    if (sway.x > .5 && mat.w > .5) { at += vec3(out2.x, 0., out2.y) * drag * .3; at.y = max(.16, at.y + .6 * t - 5.6 * t * t); }
    else if (sway.x < .5) { at += vec3(out2.x, 0., out2.y) * drag * (.5 + 1.1 * a); at.y = max(.07, at.y + (1.2 + 2.4 * b) * t - 5.6 * t * t); }
    else if (sway.x < 1.5) { at += vec3((a - .5) * .9, 0., -1.) * drag * (1.2 + 1.6 * a); at.y = max(.07, at.y + sin(min(3.1, t * (2.6 + b))) * (.35 + .9 * b) - .5 * t * t); }
    else if (sway.x < 2.5) { float w = drag * (3. + 2.5 * b); at.xz = mat2(cos(w), sin(w), -sin(w), cos(w)) * at.xz * (1. + drag * (.9 + a)); at.y = max(.05, at.y * (1. - .5 * t) + .25 * t - (1.4 + 1.6 * b) * t * t); }
    else { at += vec3(out2.x, 0., out2.y) * drag * (.25 + .55 * a) * (1.6 - .6 * min(1., at.y)); at.y = max(.10, at.y - (3.2 + 3. * b) * t * t); }
    mat3 R = turn(normalize(vec3(out2.y, (b - .5) * .8, -out2.x)), (1. - exp(-2.2 * t)) * (2. + 3.5 * a));
    p = at + R * (p - piece.xyz) * (1. - smoothstep(.7 + .25 * a, 1.05 + .15 * a, t)); n = R * n;
  }
#endif
  vec4 w = vec4((instanceMatrix * vec4(p, 1.)).xyz, 1.); vNormal = normalize(mat3(instanceMatrix) * n); vLocal = position + tint.w * vec3(3.7, 1.3, 5.1); vColor = col * tint.rgb; vData = dat; vMat = vec4(mat.xyz, tint.w);
#endif
  vWorld = w.xyz; vec4 seen = viewMatrix * w;
#ifdef HULL
  seen.xy += (mat3(viewMatrix) * vNormal).xy * uHull;
#endif
  gl_Position = projectionMatrix * seen;
#ifdef NEAR
  gl_Position.z += projectionMatrix[2][2] * float(NEAR);
#elif defined(FOE) && defined(TAPS)
  // 적마다 다르게 당기는 깊이는 행렬의 빈 칸에 실려 온다 (foes.ts put): 통째로 당기는 것, 키 1m마다 뒤로 물리는 것, 발밑 땅의 높이. 그림자를 뜰 때는 당기지 않는다
  gl_Position.z += projectionMatrix[2][2] * (instanceMatrix[0][3] - (w.y - instanceMatrix[2][3]) * instanceMatrix[1][3]);
#endif
}`

const FRAGMENT = /* glsl */ `
precision highp sampler2D;
${SENT}
#ifdef GROUND
varying vec2 vSoil;
#endif
// 알파에는 누가 앞에 섰는지를 적는다. 앞에 설수록 크고, 테를 두를 적만 양수다. 땅은 0, 주인공의 몸은 1이다. 풀과 지푸라기(비치는 것)는 제자리보다 앞으로 쳐서 적의 몸에 걸친 가닥마다 선이 그어지지 않게 한다
#ifdef FOE
varying float vFlash, vWho;
#define WHO vWho
#elif defined(GROUND)
#define WHO 0.
#elif defined(NEAR)
#define WHO 1.
#else
#define WHO (uMid - vWorld.z) * .5 - 60. - vData.y * 2.
#endif
uniform sampler2D tGrain, tShadow, tWalls; uniform vec4 uWalls; uniform mat4 uShadow; uniform float uShadowSoft, uLift, uEdge, uFlash, uMid;
uniform vec3 uView, uMoonDir, uMoon, uSky, uGround, uRimDir, uRim, uFrontDir, uFront;
layout(location = 0) out highp vec4 outColor;
float dither(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float shadow(vec3 p, vec3 n){
  vec3 c = (uShadow * vec4(p + n * .04, 1.)).xyz * .5 + .5; if (c.x < 0. || c.y < 0. || c.x > 1. || c.y > 1.) return 1.;
  float a0 = dither(gl_FragCoord.xy) * 6.2832, s = 0.;
  for (int i = 0; i < TAPS; i++) { float r = sqrt((float(i) + .5) / float(TAPS)), a = a0 + float(i) * 2.39996; s += step(c.z - .0009, textureLod(tShadow, c.xy + vec2(cos(a), sin(a)) * r * uShadowSoft, 0.).r); }
  return s / float(TAPS);
}
// 높낮이 h 만큼 면의 방향을 흔든다
vec3 bump(vec3 N, float h){ vec3 dx = dFdx(vWorld), dy = dFdy(vWorld), r1 = cross(dy, N), r2 = cross(N, dx); float det = dot(dx, r1); return normalize(abs(det) * N - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2)); }
// 끌로 떠낸 자국: 얕은 숟가락 자리가 비늘처럼 겹친다
float gouge(vec2 p, out float id){ vec2 c = vec2(.075, .17); float row = floor(p.x / c.x), o = fract(sin(row * 17.3) * 43.7); vec2 q = vec2(p.x / c.x - row, p.y / c.y + o); id = fract(sin(row * 3.1 + floor(q.y) * 7.7) * 91.3); q = fract(q) - .5; return dot(q, q); }
void main(){
  vec3 N0 = normalize(vNormal), V = uView; if (dot(N0, V) < 0.) N0 = normalize(N0 - 1.02 * V * dot(N0, V));
  vec3 color = vColor, N; float ao = vData.x, trans = vData.y, glow = vData.z, gloss = min(vData.w, 1.), h;
#ifdef GROUND
  // vSoil: x 흙길(1) ↔ 숲 바닥(0), y 서리
  vec4 a = texture(tGrain, vLocal.xz * .11), b = texture(tGrain, vLocal.zx * .37 + .3), c0 = texture(tGrain, vLocal.xz * .9 + .7); float e = smoothstep(.35, .65, vSoil.x + (a.g - .5) * .5 + (b.g - .5) * .3);
  vec3 soil = mix(vec3(.040, .046, .048), vec3(.058, .064, .062), smoothstep(.3, .7, a.b)) * (.88 + .24 * b.g), turf = mix(vec3(.012, .021, .034), vec3(.018, .030, .044), smoothstep(.35, .65, b.g));
  color = mix(turf, soil, e); color = mix(color, vec3(.060, .085, .115), vSoil.y * smoothstep(.42, .66, a.g * .5 + b.g * .5) * .55);
  h = (b.g * .045 + c0.g * .012 + a.g * .10 + c0.a * .006 * (1. - e)) * mix(1.2, .55, e); gloss = .12;
#ifdef WALLS
  color = mix(color, vec3(.45, .06, .32), .55 * (1. - step(.5, texture(tWalls, (vWorld.xz - uWalls.xy) / uWalls.zw).r)));
#endif
#else
  vec2 q = vMat.yz; float grain = vMat.x, s = vMat.w * 7.3;
  if (grain < .5) h = texture(tGrain, vLocal.xy * .9 + vLocal.zy * .7).g * .004;
  else if (grain < 1.5) { float f = texture(tGrain, vec2(q.y * .42 + s, q.x * .06)).r; h = f * .028; color *= .50 + .98 * smoothstep(.30, .70, f); }
  else if (grain < 2.5) { float id, g = gouge(q + s, id), r = texture(tGrain, vec2(q.x * .55 + s, q.y * .12)).r; h = g * .020 + r * .012; color *= (.80 + .22 * id) * (.62 + .72 * smoothstep(.3, .7, r)) * (1.06 - .42 * g); }
  else if (grain < 3.5) { vec4 a = texture(tGrain, vec2(q.y * .42 + s, q.x * .10)), b = texture(tGrain, vec2(q.y * .13 + s, q.x * .21)); float d = smoothstep(.60, .68, a.r) * smoothstep(.45, .6, b.g + .08); h = a.r * .012 - d * .010; color *= .86 + .24 * a.g; color = mix(color, vec3(.030, .032, .038), d * .88); }
  else if (grain < 4.5) { vec4 a = texture(tGrain, vLocal.xy * .7 + vLocal.z * .31), b = texture(tGrain, vLocal.zy * 1.9 + vLocal.x * .5); h = a.g * .07 + b.g * .03; color *= .45 + .65 * a.g + .45 * b.g; }
  else { vec4 a = texture(tGrain, q * 1.1); h = texture(tGrain, vLocal.xy * 1.6 + vLocal.zy * 1.1).a * .010 + a.g * .012; color *= .82 + .34 * a.g; }
#endif
  N = bump(N0, h);
  float lit = shadow(vWorld, N0), nl = dot(N, uMoonDir), wrap = .12 + trans * .35, ndv = clamp(dot(N, V), 0., 1.);
  vec3 c = color * uMoon * clamp((nl + wrap) / (1. + wrap), 0., 1.) * mix(lit, 1., trans * .15) * mix(1., ao, .5);
  c += color * mix(uGround, uSky, N.y * .5 + .5) * ao;
  c += color * uFront * pow(clamp(dot(N, uFrontDir) * .5 + .5, 0., 1.), 1.8) * ao;
  c += (color * .75 + .06) * uRim * pow(clamp(dot(N, uRimDir), 0., 1.), 1.6) * (.25 + .75 * pow(1. - ndv, 1.6)) * mix(ao, 1., .3) * mix(.35, 1., lit);
  c += uMoon * pow(clamp(dot(N, normalize(uMoonDir + V)), 0., 1.), mix(10., 60., gloss)) * mix(.01, .28, gloss * gloss) * lit * smoothstep(-.02, .2, nl);
  c += uSky * pow(1. - ndv, 4.) * .10 * gloss * ao;
  // 싸움에서 읽혀야 하는 것(적 · 주인공)은 스스로 조금 밝고, 주인공은 테까지 밝다
  c += color * uLift * (.5 + .5 * ndv) * mix(ao, 1., .3) + (color * .8 + vec3(.30, .26, .20)) * uEdge * pow(1. - ndv, 2.) * smoothstep(-1.4, .4, N.y);
  // 주인공이 맞은 순간 몸이 붉게 달아오른다. 하얗게 번쩍이는 것은 맞은 적뿐이라, 누가 다쳤는지 빛깔로 갈린다. 번지면 짙은 테를 지우므로 빛보다 어둡게 둔다
  if (uFlash > 0.) c = mix(c, (min(color, .7) * vec3(1.3, .95, .9) + vec3(.38, .02, .03)) * (.6 + .4 * ndv) * mix(.4, 1., ao), uFlash);
#ifdef FOE
  // 맞은 적은 온몸이 하얗다: 번지기 바로 앞까지 밝히고, 생김새는 윤곽 쪽의 옅은 그늘로만 남긴다
  c = mix(c, vec3(1.22, 1.25, 1.29) * (.62 + .38 * ndv) * mix(.55, 1., ao), vFlash);
#endif
  outColor = vec4(max(c + color * glow, 0.), WHO);
}`

/** 결 그림 하나에 넷: R 한 방향으로 길게 뻗은 결(짚 · 나뭇결), G 굵은 얼룩, B 아주 굵은 얼룩, A 잔 알갱이 */
const GRAINS: readonly (readonly [gx: number, gy: number, seed: number, weight: number])[][] = [
  [[64, 5, 1, 0.35], [170, 9, 2, 0.4], [400, 22, 3, 0.25]],
  [[11, 11, 4, 0.5], [29, 29, 5, 0.32], [73, 73, 6, 0.18]],
  [[4, 4, 7, 0.65], [9, 9, 8, 0.35]],
  [[190, 190, 9, 0.55], [420, 420, 10, 0.45]],
]
/** 격자의 난수를 부드럽게 이어 얹는다. 격자의 줄마다 가로를 먼저 이어 두고 세로를 섞는다: 점마다 네 귀를 읽으면 느린 기기에서 이것만 1초가 넘는다 */
export function grain(size: number) {
  const data = new Uint8Array(size * size * 4)
  const sum = new Float64Array(size * size)
  /** 0 ~ size 를 격자 n 칸으로: 왼쪽 칸과 오른쪽 칸, 그 사이의 어디 */
  const steps = (n: number) =>
    Array.from({ length: size }, (_, x) => {
      const X = (x / size) * n
      const i = Math.floor(X)
      const t = X - i
      return [i % n, (i + 1) % n, t * t * (3 - 2 * t)] as const
    })
  GRAINS.forEach((layers, k) => {
    sum.fill(0)
    for (const [gx, gy, seed, weight] of layers) {
      const r = rng(seed)
      const v = Float32Array.from({ length: gx * gy }, () => r())
      const rows = new Float64Array(gy * size)
      const across = steps(gx)
      for (let j = 0; j < gy; j++) for (let x = 0; x < size; x++) {
        const [a, b, u] = across[x]!
        rows[j * size + x] = v[j * gx + a]! * (1 - u) + v[j * gx + b]! * u
      }
      steps(gy).forEach(([a, b, w], y) => {
        for (let x = 0; x < size; x++) sum[y * size + x]! += (rows[a * size + x]! * (1 - w) + rows[b * size + x]! * w) * weight
      })
    }
    for (let i = 0; i < sum.length; i++) data[i * 4 + k] = sum[i]! * 255
  })
  return data
}
function grainTexture(size = 1024) {
  const t = new THREE.DataTexture(grain(size), size, size, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

/** 화면 가득 한 번 칠하는 판 */
class Pass {
  readonly scene = new THREE.Scene()
  readonly mat: THREE.ShaderMaterial
  private static readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  constructor(fragment: string, u: Record<string, THREE.IUniform>, blend = false) {
    this.mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `precision highp float; varying vec2 v; layout(location = 0) out highp vec4 o; ${fragment}`,
      uniforms: u,
      depthTest: false,
      depthWrite: false,
      ...(blend ? { blending: THREE.AdditiveBlending, transparent: true } : {}),
    })
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat)
    quad.frustumCulled = false
    this.scene.add(quad)
  }
  run(r: THREE.WebGLRenderer, to: THREE.WebGLRenderTarget | null) {
    r.setRenderTarget(to)
    r.render(this.scene, Pass.cam)
  }
}

export type Kind = 'still' | 'foe' | 'hero' | 'ground'

/** 비치는 것은 빛깔만 섞고, 알파에 적힌 앞뒤 차례(FRAGMENT 의 WHO)는 건드리지 않는다 */
function over<M extends THREE.Material>(m: M) {
  if (m.blending !== THREE.CustomBlending) Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: m.blending === THREE.AdditiveBlending ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor })
  return Object.assign(m, { blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor })
}
/** 책이 든 모델인가: 책의 뼈에 매인 점이 있다 */
function hasBook(g: THREE.BufferGeometry): boolean {
  return (g.userData.book ??= Array.from(g.getAttribute('joint')?.array ?? []).some((j) => j >= EXTRAS[0] && j <= EXTRAS[3]))
}

/** 같은 모델 여럿을 한 번에 그리는 묶음. 자리마다 행렬과 [색 셋, 난수] */
export class Batch {
  readonly mesh: THREE.InstancedMesh
  readonly tint: THREE.InstancedBufferAttribute
  /** 적의 움직임 (draw.ts 점 셰이더의 sway · act) */
  readonly sway?: THREE.InstancedBufferAttribute
  readonly act?: THREE.InstancedBufferAttribute
  count = 0
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, readonly cap: number, moving: boolean) {
    const each = () => new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage)
    this.mesh = new THREE.InstancedMesh(geo, mat, cap)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    geo.setAttribute('tint', (this.tint = each()))
    if (moving) {
      geo.setAttribute('sway', (this.sway = each()))
      geo.setAttribute('act', (this.act = each()))
    }
  }
  /** 자리 하나를 잡는다. 꽉 찼으면 -1 */
  next() {
    return this.count < this.cap ? this.count++ : -1
  }
  /** 채운 만큼만 올려 보낸다 */
  send() {
    this.mesh.count = this.count
    this.mesh.visible = this.count > 0
    if (!this.count) return
    for (const a of [this.mesh.instanceMatrix, this.tint, this.sway, this.act]) {
      if (!a) continue
      a.clearUpdateRanges()
      a.addUpdateRange(0, this.count * a.itemSize)
      a.needsUpdate = true
    }
  }
}

export class Painter {
  private readonly r: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 200)
  private readonly sun = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 160)
  private readonly mats: Record<Kind, THREE.ShaderMaterial>
  private readonly depths: Record<Kind, THREE.ShaderMaterial>
  private readonly hull: THREE.ShaderMaterial
  private readonly casts: { mesh: THREE.Mesh; kind: Kind }[] = []
  private readonly quiet: THREE.Object3D[] = []
  private readonly shadowMap: THREE.WebGLRenderTarget
  private hdr: THREE.WebGLRenderTarget
  private mips: THREE.WebGLRenderTarget[] = []
  private readonly down: Pass
  private readonly up: Pass
  private readonly out: Pass
  private reach = 1
  private size = { w: 4, h: 4, dpr: 1, half: { x: 1, z: 1 } }

  constructor(canvas: HTMLCanvasElement, private readonly quality: Quality, walls?: { texture: THREE.Texture; area: THREE.Vector4 }) {
    const r = (this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }))
    r.autoClear = false
    r.outputColorSpace = THREE.LinearSRGBColorSpace
    r.toneMapping = THREE.NoToneMapping
    uniforms.tGrain.value = grainTexture()
    if (walls) {
      uniforms.tWalls.value = walls.texture
      uniforms.uWalls.value.copy(walls.area)
    }
    const make = (fragmentShader: string) => (defines: Record<string, number>, lift = 0, edge = 0) =>
      new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader, defines, uniforms: { ...uniforms, uLift: { value: lift }, uEdge: { value: edge }, uFlash: { value: 0 } } })
    const taps = { TAPS: quality.shadowTaps }
    const paint = make(FRAGMENT)
    const depth = make('layout(location = 0) out highp vec4 o; void main(){ o = vec4(1.); }')
    this.mats = { still: paint(taps), foe: paint({ ...taps, FOE: 1 }, 0.24), hero: paint({ ...taps, NEAR: HERO_NEAR }, 0.6, 1.9), ground: paint(walls ? { ...taps, GROUND: 1, WALLS: 1 } : { ...taps, GROUND: 1 }) }
    this.hull = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader: 'layout(location = 0) out highp vec4 o; void main(){ o = vec4(.002, .004, .009, 1.); }', defines: { NEAR: HERO_NEAR - 0.4, HULL: 1 }, uniforms: { uHull: { value: HULL } }, side: THREE.BackSide })
    this.depths = { still: depth({}), foe: depth({ FOE: 1 }), hero: depth({}), ground: depth({ GROUND: 1 }) }

    for (const m of [this.mats.hero, this.depths.hero, this.hull]) addBones(m)
    // 주인공의 몸은 제 차례(1)를 적고 짙은 테는 땅처럼 비운다: 적의 테가 주인공의 테에는 겹쳐도 몸에는 올라타지 않는다. 옅어진 책은 뒤에 비치는 적의 차례를 그대로 남긴다
    for (const m of [this.mats.hero, this.hull]) {
      Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: m === this.hull ? THREE.ZeroFactor : THREE.OneMinusConstantAlphaFactor, blendDstAlpha: THREE.ConstantAlphaFactor })
      m.onBeforeRender = (_r, _s, _c, g) => {
        m.blendAlpha = m.uniforms.uGlass!.value > 0 && hasBook(g) ? 1 : 0
      }
    }
    for (const m of [this.mats.foe, this.mats.still]) for (const side of ['vertexShader', 'fragmentShader'] as const) m[side] = m[side].replace(SENT, STEADY)

    const nearest = { magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter }
    this.shadowMap = new THREE.WebGLRenderTarget(quality.shadow, quality.shadow, nearest)
    this.shadowMap.depthTexture = new THREE.DepthTexture(quality.shadow, quality.shadow, THREE.UnsignedIntType)
    uniforms.tShadow.value = this.shadowMap.depthTexture
    this.hdr = this.target(4, 4)

    // 밝은 곳만 골라 반씩 줄이고, 다시 키우며 겹쳐 번지게 한다. 알파에는 곁에 선 적의 테가 얼마나 짙을지를 함께 줄여 담는다: 테는 그 둘레에서만 찾는다
    this.down = new Pass(
      `uniform sampler2D t; uniform vec2 px; uniform bool first; void main(){ vec3 s = vec3(0.); float w = 0., near = 0.; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec4 a = texture(t, v + vec2(i, j) * px * 1.2); vec3 c = a.rgb; near = max(near, first ? clamp(a.a / 40. - .25, 0., 1.) : a.a); float k = (i == 0 ? 2. : 1.) * (j == 0 ? 2. : 1.); if (first) { c *= smoothstep(1.3, 3.2, max(c.r, max(c.g, c.b))); c = min(c, vec3(8.)); } s += c * k; w += k; } o = vec4(s / w, near); }`,
      { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: false } },
    )
    this.up = new Pass(
      `uniform sampler2D t; uniform vec2 px; void main(){ vec3 s = vec3(0.); for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) s += texture(t, v + vec2(i, j) * px).rgb * (i == 0 ? 2. : 1.) * (j == 0 ? 2. : 1.); o = vec4(s / 16. * .85, 1.); }`,
      { t: { value: null }, px: { value: new THREE.Vector2() } },
      true,
    )
    over(this.up.mat)
    this.out = new Pass(
      `uniform sampler2D t, bloom, near, crowd; uniform vec2 rim;
      // 테: 나보다 앞에 선 적이 테의 굵기 안에 있으면 그 적의 테다. 떼가 검게 뭉치지 않게 적과 적 사이는 반만 굵다
      float ink(float a){
        float me = abs(a), n = 0., hi = 0., lo = me, low = min(a, 0.), f; bool bare = me < 8.; vec2 w = a > 8. ? rim * .5 : rim, px = 1. / vec2(textureSize(t, 0)), d = vec2(1., 0.);
        #define LOOK(at) { f = textureLod(t, v + at, 0.).a; hi = max(hi, f); n += .5 * clamp(bare ? f / 40. - .25 : (f - me) * 3. - .06, 0., 1.); }
        for (int i = 0; i < 4; i++) { LOOK(d * px) if (f > me - 3.) lo = min(lo, f); low = min(low, f); d = vec2(-d.y, d.x); }
        float side = hi;
        // 주인공의 몸이다. 다만 곁에 적과 나무(풀)가 함께 있으면, 그 둘이 반씩 걸쳐 같은 값으로 섞인 것이다
        if (a > .2 && a < 1.5 && !(side > 8. && low < -8.)) return 0.;
        for (int i = 0; i < 16; i++) { LOOK(d * w) d = mat2(.92388, .38268, -.38268, .92388) * d; }
        // 빈 땅의 안쪽 고리는 반으로 줄이며 두 화소쯤 넓힌 판(near)에서 본다: 가는 가지와 털의 끝은 열여섯 군데 사이로 빠져, 이것이 없으면 테가 빗살처럼 갈라진다. 고리 안에서 가르면 두 쪽을 다 읽어 이 패스가 1.6배로 느려진다
        if (bare) for (int i = 0; i < 8; i++) { f = textureLod(near, v + d * max(w - 2. * px, 0.), 0.).a; hi = max(hi, f * 40. + 10.); n += f; d = mat2(.70711, .70711, -.70711, .70711) * d; }
        else for (int i = 0; i < 8; i++) { LOOK(d * w * .55) d = mat2(.70711, .70711, -.70711, .70711) * d; }
        // 몸이 반만 덮은 화소는 반만 긋는다: 선의 안쪽도 바깥쪽처럼 매끈하다. 덮은 몫은 곁의 몸(side)과 뒤(땅은 0, 나무와 풀은 low) 사이의 어디쯤인지로 안다. 표본 넷 가운데 셋을 덮으면 .75다
        // 옅어지는 조각(45 아래. 휴대폰 화면의 맨 위에 선 적은 49다)의 테는 함께 옅어진다
        float body = a != 0. && side > 8. && a < max(45., side * .8) ? (a - low) / (max(48., side) - low) : side > me + .06 && lo < me - .06 ? (me - lo) / (side - lo) : 0.;
        return min(1., n) * (1. - body) * (bare ? clamp(hi / 40. - .25, 0., 1.) : 1.);
      }
      vec3 tone(vec3 x){ vec3 a = (x * (2.35 * x + .09)) / (x * (2.2 * x + .62) + .16); return clamp(mix(vec3(dot(a, vec3(.3, .59, .11))), a, 1.06), 0., 1.); }
      void main(){
        vec4 here = texture(t, v); vec3 c = here.rgb;
        // 하얗게 번쩍이는 적(1.29)보다 밝은 빛과, 그보다 어두워도 빛깔이 짙은 빛(적의 불, 예고의 선, 유물의 별) 위에는 긋지 않는다: 앞을 지나는 빛을 뒤에 선 적의 테가 토막 내지 않는다. 땅에 옅게 번진 빛에는 긋는다
        if (textureLod(crowd, v, 0.).a > 0.) { float top = max(c.r, max(c.g, c.b)), hue = top - min(c.r, min(c.g, c.b)); c = mix(c, vec3(.002, .004, .009), ink(here.a) * (1. - smoothstep(1.3, 1.5, top)) * (1. - smoothstep(.65, 1.07, hue))); }
        c += texture(bloom, v).rgb * .25; vec2 q = v - .5; c *= 1. - .1 * smoothstep(.12, .62, dot(q, q) * 1.35); c = tone(c * .62);
        c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); c += vec3(.008, .014, .026) * (1. - c); c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5) - .5) / 220.; o = vec4(c, 1.); }`,
      { t: { value: null }, bloom: { value: null }, near: { value: null }, crowd: { value: null }, rim: { value: new THREE.Vector2() } },
    )
  }

  private target(w: number, h: number, samples = 0) {
    return new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples, depthBuffer: samples > 0, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter })
  }

  /** 모델을 빚는 동안 셈(셰이더)을 한꺼번에 그래픽 카드에 맡긴다. 처음 그릴 때 하나씩 옮기면 첫 적이 서는 장이 1초 넘게 멎는다 */
  async warm() {
    const stand = new THREE.Scene()
    // 자리와 방향이 있는 모델이어야 실제로 그릴 때와 같은 셰이더가 된다
    const none = new THREE.PlaneGeometry(0, 0)
    for (const m of [...Object.values(this.mats), ...Object.values(this.depths), this.hull]) stand.add('GROUND' in m.defines! ? new THREE.Mesh(none, m) : new THREE.InstancedMesh(none, m, 1))
    for (const p of [this.down, this.up, this.out]) stand.add(new THREE.Mesh(none, p.mat))
    // 실제로 그리는 버퍼를 걸고 옮긴다: 화면에 바로 그릴 때와 셰이더가 달라서, 걸지 않으면 처음 그릴 때 다시 옮긴다
    this.r.setRenderTarget(this.shadowMap)
    const done = [this.r.compileAsync(stand, this.cam), this.r.compileAsync(this.scene, this.cam)]
    this.r.setRenderTarget(null)
    await Promise.all(done)
  }

  /** 처음에 빼 둔 셈(marks.ts 의 토르의 빛)을 뒤에서 옮기고, 다 되면 갈아 끼운다 */
  async ripen() {
    const late: [THREE.Mesh, THREE.Material][] = []
    this.scene.traverse((o) => o.userData.full && late.push([o as THREE.Mesh, o.userData.full]))
    const stand = new THREE.Scene()
    for (const [m, full] of late) {
      // 몸 위에만 남는 판처럼 깊이를 달리 견주는 것도 그대로 이어받는다 (gods.ts)
      full.depthFunc = (m.material as THREE.Material).depthFunc
      stand.add(new THREE.Mesh(m.geometry, full))
    }
    this.r.setRenderTarget(this.shadowMap)
    const done = this.r.compileAsync(stand, this.cam)
    this.r.setRenderTarget(null)
    await done
    for (const [m, full] of late) m.material = over(full)
  }

  /** 짙은 테의 굵기에 곱하는 값 (land.ts viewOf 의 pen) */
  set pen(k: number) {
    this.hull.uniforms.uHull!.value = HULL * k
    this.rim = RIM * k
  }
  private rim = RIM
  /** 창 크기와, 그 안에 보이는 넓이 (미터: 땅에서 잰 가로 · 세로의 반) */
  resize(w: number, h: number, dpr: number, half: { x: number; z: number }) {
    this.size = { w, h, dpr, half }
    const k = Math.min(dpr, Math.sqrt(this.quality.pixels / (w * h))) * this.scale
    const W = Math.max(2, Math.round(w * k))
    const H = Math.max(2, Math.round(h * k))
    this.r.setPixelRatio(1)
    this.r.setSize(W, H, false)
    this.hdr.dispose()
    for (const m of this.mips) m.dispose()
    this.hdr = this.target(W, H, this.quality.samples)
    this.mips = Array.from({ length: this.quality.bloomSteps }, (_, i) => this.target(Math.max(2, W >> (i + 1)), Math.max(2, H >> (i + 1))))
    const tall = half.z * Math.sin(PITCH)
    Object.assign(this.cam, { left: -half.x, right: half.x, top: tall, bottom: -tall })
    this.cam.updateProjectionMatrix()
    this.reach = Math.hypot(half.x, half.z) + 1
    Object.assign(this.sun, { left: -this.reach, right: this.reach, top: this.reach, bottom: -this.reach })
    this.sun.updateProjectionMatrix()
    uniforms.uShadowSoft.value = 0.05 / this.reach
  }

  /** 안쪽 해상도를 몇 배로 그릴까 (느린 기기에서 내린다) */
  private scale = 1
  rescale(scale: number) {
    this.scale = scale
    this.resize(this.size.w, this.size.h, this.size.dpr, this.size.half)
  }
  /** 주인공이 붉게 달아오르는 세기 (0~1) */
  set flash(k: number) {
    this.mats.hero.uniforms.uFlash!.value = k
  }
  get facing() {
    return this.cam.quaternion
  }

  /** 빚은 모델을 그래픽 카드에 올릴 꼴로 */
  static geometry(b: Baked) {
    const g = new THREE.BufferGeometry()
    const set = (name: string, v: Float32Array, size: number) => g.setAttribute(name, new THREE.BufferAttribute(v, size))
    set('position', b.pos, 3)
    set('normal', b.nor, 3)
    set('col', b.col, 3)
    set('dat', b.dat, 4)
    set('mat', b.mat, 4)
    if (b.piece) set('piece', b.piece, 4)
    g.setIndex(new THREE.BufferAttribute(b.idx, 1))
    return g
  }

  batch(b: Baked, kind: Exclude<Kind, 'ground'>, cap: number, casts: boolean) {
    const batch = new Batch(Painter.geometry(b), this.mats[kind], cap, kind === 'foe')
    this.put(batch.mesh, kind, casts)
    return batch
  }
  /** 묶음의 몸마다 짙은 테를 두른다. 몸을 살짝 부풀린 뒷면이라 몸이 움직이면 함께 움직인다 */
  outline(b: Batch) {
    const m = new THREE.InstancedMesh(b.mesh.geometry, this.hull, b.cap)
    m.instanceMatrix = b.mesh.instanceMatrix
    m.onBeforeRender = b.mesh.onBeforeRender
    m.frustumCulled = false
    this.add(m)
  }
  ground(g: THREE.BufferGeometry) {
    const m = new THREE.Mesh(g, this.mats.ground)
    // 위에 선 것부터 그려 가려진 땅을 칠하지 않는다
    m.renderOrder = 1
    this.put(m, 'ground', false)
  }
  /** 그림자를 드리우지 않고 제 재질로 그리는 것 (발밑 그늘). 여럿을 묶은 것도 된다 (?heavy 의 빛판) */
  add(o: THREE.Object3D) {
    o.traverse((c) => {
      const m = (c as THREE.Mesh).material as THREE.Material | undefined
      if (m?.transparent) over(m)
    })
    this.scene.add(o)
    this.quiet.push(o)
  }
  private put(mesh: THREE.Mesh, kind: Kind, casts: boolean) {
    this.scene.add(mesh)
    if (casts) this.casts.push({ mesh, kind })
    else this.quiet.push(mesh)
  }

  /** 땅의 (x, z)를 화면 가운데에 두고 그린다 */
  draw(x: number, z: number) {
    const { r, cam } = this
    cam.position.set(x, Math.sin(PITCH) * 90, z + Math.cos(PITCH) * 90)
    cam.lookAt(x, 0, z)
    cam.updateMatrixWorld()
    cam.getWorldDirection(uniforms.uView.value).negate()
    uniforms.uMid.value = z
    this.shadows(x, z)
    r.setRenderTarget(this.hdr)
    r.setClearColor(0x0a1222, 1)
    r.clear()
    r.render(this.scene, cam)
    this.finish()
  }

  private shadows(x: number, z: number) {
    const { r, sun } = this
    sun.position.set(0, 0, 0)
    sun.lookAt(uniforms.uMoonDir.value.clone().negate())
    sun.updateMatrixWorld()
    // 그림자 칸에 맞춰 옮긴다: 걷는 동안 그림자의 가장자리가 기어 다니지 않게
    const texel = (this.reach * 2) / this.quality.shadow
    const at = new THREE.Vector3(x, 0, z).applyMatrix4(sun.matrixWorldInverse)
    at.x = Math.round(at.x / texel) * texel
    at.y = Math.round(at.y / texel) * texel
    sun.position.copy(at.applyMatrix4(sun.matrixWorld)).addScaledVector(uniforms.uMoonDir.value, 80)
    sun.updateMatrixWorld()
    uniforms.uShadow.value.multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse)
    const shown = this.quiet.filter((o) => o.visible)
    for (const o of shown) o.visible = false
    for (const c of this.casts) c.mesh.material = this.depths[c.kind]
    r.setRenderTarget(this.shadowMap)
    r.setClearColor(0xffffff, 1)
    r.clear()
    r.render(this.scene, sun)
    for (const o of shown) o.visible = true
    for (const c of this.casts) c.mesh.material = this.mats[c.kind]
  }

  private finish() {
    const { r, down, up, out, mips } = this
    let from = this.hdr
    mips.forEach((m, i) => {
      down.mat.uniforms.t!.value = from.texture
      down.mat.uniforms.px!.value.set(1 / from.width, 1 / from.height)
      down.mat.uniforms.first!.value = i === 0
      down.run(r, m)
      from = m
    })
    for (let i = mips.length - 1; i > 0; i--) {
      up.mat.uniforms.t!.value = mips[i]!.texture
      up.mat.uniforms.px!.value.set(1 / mips[i]!.width, 1 / mips[i]!.height)
      up.run(r, mips[i - 1]!)
    }
    out.mat.uniforms.t!.value = this.hdr.texture
    out.mat.uniforms.bloom!.value = out.mat.uniforms.near!.value = mips[0]!.texture
    out.mat.uniforms.rim!.value.set(this.rim / (this.cam.right * 2), this.rim / (this.cam.top * 2))
    // 테보다 넓은 둘레까지 번져 있는 칸을 고른다
    out.mat.uniforms.crowd!.value = mips[(this.rim / (this.cam.right * 2)) * this.hdr.width > 6 ? 3 : 2]!.texture
    out.run(r, null)
  }

  get info() {
    return this.r.info
  }
}
