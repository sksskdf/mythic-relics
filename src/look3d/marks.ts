import * as THREE from 'three'

/**
 * 빛과 표시를 그리는 판들. 땅에 눕는 것(ground)과 화면을 보고 서는 것(air), 묶음 둘로 한 번씩만 그린다.
 * 매 장마다 비우고 다시 채운다: 규칙의 상태를 그대로 옮길 뿐 무엇도 기억하지 않는다.
 * 섞는 법이 하나라(미리 곱한 불투명도) 밝히는 빛과 어둡게 가리는 띠를 한 묶음에 담는다.
 */

/** 모양과 그 뜻 [모양, a, b, c] */
export const SHAPE = {
  /** 알약: a 길이(왼쪽 끝에서 오른쪽 끝까지 가운데 줄), b 반지름, c 차오른 정도 (음수면 테두리만) */
  capsule: 0,
  /** 부채꼴의 빛: a 반지름, b 한쪽으로 벌어진 각도, c 지나간 시간 (0~1) */
  sweep: 1,
  /** 고리: a 반지름, b 굵기 */
  ring: 2,
  /** 가운데가 짙은 얼룩: a 가장자리로 사그라드는 세기 */
  glow: 3,
  /** 알갱이: 흰 심과 둘레의 빛 */
  orb: 4,
  /** 적의 불: 오른쪽으로 날고 왼쪽으로 꼬리를 끈다. a 시간 */
  fire: 5,
  /** 한 줄기. c 가 1이면 왼쪽 밑이 넓고 오른쪽 끝이 뾰족한 가시 */
  streak: 6,
  /** 모닥불: a 시간 */
  flame: 7,
  /** 뒤를 어둡게 가리는 그늘 (판을 채우는 타원) */
  shade: 8,
} as const

export type Hue = readonly [number, number, number]
/** 적의 불. 청록은 여기에만 쓴다 */
export const TEAL: Hue = [0.08, 1.15, 0.98]
/** 유물의 빛 */
export const GOLD: Hue = [2.2, 1.35, 0.35]
export const PALE: Hue = [1.15, 1.25, 1.4]
/** 내가 휘두른 빛. 맞은 순간의 흰빛과 헷갈리지 않게 달빛처럼 푸르다 */
export const MOON: Hue = [0.34, 0.72, 1.75]

/** 겹친 알약이 바깥 둘레를 함께 두르는 수. 테두리의 픽셀마다 이만큼 돌므로 적게 둔다 */
export const WELD = 6

const VERTEX = (flat: boolean) => /* glsl */ `
attribute vec4 at, box, shape, hue; varying vec2 v, vShade, vAt; varying vec4 vShape, vHue; uniform float uPen;
void main(){
  vShade = position.xy;
  // at: 자리와, 카메라 쪽으로 당긴 깊이(미터) / box: 돌린 각의 코사인 · 사인, 가로 · 세로의 반
  // 선이 굵어지는 만큼 판도 넓힌다
  v = position.xy * (box.zw + .12 * (uPen - 1.)); vShape = shape; vHue = hue;
  vec2 p = vec2(v.x * box.x - v.y * box.y, v.x * box.y + v.y * box.x);
  vec3 w = at.xyz + ${flat ? 'vec3(p.x, 0., p.y)' : 'vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * p.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * p.y'};
  vAt = w.xz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); gl_Position.z += projectionMatrix[2][2] * at.w;
}`

const FRAGMENT = /* glsl */ `
varying vec2 v, vShade, vAt; varying vec4 vShape, vHue; uniform float uPen, uWeldR[${WELD}]; uniform vec4 uWeld[${WELD}]; uniform int uWelds; layout(location = 0) out highp vec4 o;
float h2(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + 1.), f.x), f.y); }
// 빛 l 과 가림 k 를 내보낸다
void put(vec3 l, float k){ o = vec4(l * vHue.a, clamp(k * vHue.a, 0., 1.)); }
void main(){
  float kind = vShape.x, a = vShape.y, b = vShape.z, c = vShape.w; vec3 hue = vHue.rgb;
  if (kind < .5) {
    float d = length(vec2(v.x - clamp(v.x, -a * .5, a * .5), v.y)) - b, px = fwidth(d), u = d;
    // 겹친 예고는 테두리를 저마다 두르지 않고 바깥 둘레 하나로 두른다: 그 안이 모두 위험하다
    if (d > -.15 * uPen) for (int i = 0; i < uWelds; i++) { vec2 q = vAt - uWeld[i].xy, e = uWeld[i].zw; u = min(u, length(q - e * clamp(dot(q, e) / max(dot(e, e), 1e-4), 0., 1.)) - uWeldR[i]); }
    float in1 = smoothstep(px, 0., d), inU = smoothstep(px, 0., u), edge = smoothstep(-.075 * uPen - px, -.06 * uPen, u) * inU, out1 = smoothstep(.12 * uPen, .05 * uPen, u) * (1. - inU);
    float head = a * .5 + b, full = smoothstep(0., .06, mix(-head, head, c) - v.x);
    if (c < 0.) { put(hue * edge, max(edge, (out1 + inU * smoothstep(-.14 * uPen, -.08 * uPen, u)) * .7)); return; }
    put(hue * (edge + in1 * (.02 + .10 * full)), out1 * .92 + in1 * (.55 + .1 * full) + edge * .45);
  } else if (kind < 1.5) {
    float r = length(v), t = atan(v.y, v.x), px = fwidth(r), s = (t + b) / (2. * b), sweep = min(1., c * 2.4), fade = 1. - smoothstep(.35, 1., c);
    float in1 = smoothstep(px, 0., r - a) * smoothstep(b + .02, b - .02, abs(t)) * smoothstep(sweep + .02, sweep - .04, s);
    // 날은 흐려지지 않고 얇아지며 사라진다: 마지막까지 윤곽이 또렷하다
    float thick = .05 * uPen + a * .36 * sin(3.1416 * clamp(s, 0., 1.)) * fade, blade = smoothstep(a - thick - .02, a - thick + .02, r) * in1;
    float side = smoothstep(b + .06, b, abs(t)) * smoothstep(sweep + .06, sweep, s), out1 = max(smoothstep(a + .12 * uPen, a + .04 * uPen, r) * step(a, r), smoothstep(a - thick - .12 * uPen, a - thick - .03 * uPen, r) * step(r, a)) * side * (1. - blade);
    float gone = smoothstep(1., .85, c);
    put(hue * blade * gone, (out1 * .8 + blade) * gone);
  } else if (kind < 2.5) {
    b *= uPen; float d = abs(length(v) - a), px = fwidth(d); put(hue * smoothstep(b * .5 + px, b * .5 - px, d), .5 * smoothstep(b * 1.6, b * .6, d));
  } else if (kind < 3.5) {
    put(hue * pow(max(0., 1. - length(v / b)), a), 0.);
  } else if (kind < 4.5) {
    float r = length(v) / a; put(hue * (smoothstep(.42, .30, r) + .35 * pow(max(0., 1. - r), 2.)), .8 * smoothstep(.62, .42, r));
  } else if (kind < 5.5) {
    // 앞은 둥글고 뒤로 갈수록 갈라지는 불. 둘레의 짙은 띠가 밝은 짚 앞에서도 갈라 놓는다
    float tail = max(0., -v.x / b), w = b * mix(1., .25, min(1., tail * .4)), n = n2(vec2(v.x * 9. / b * .3 + a * 14., v.y * 6. / b * .3)) - .5;
    float d = length(vec2(max(v.x, 0.) + min(v.x, 0.) * .32, v.y + n * b * .7 * min(1., tail * .5))) / w;
    float body = smoothstep(1., .8, d), core = smoothstep(.62, .3, d);
    put(mix(hue, vec3(1.3, 1.9, 1.8), core) * body, .94 * smoothstep(1. + .6 * uPen, 1. + .25 * uPen, d));
  } else if (kind < 6.5) {
    float t = v.x / a * .5 + .5, w = b * (c > .5 ? 1. - t : sin(3.1416 * pow(clamp(t, 0., 1.), 1.6))), d = abs(v.y) - w, px = fwidth(v.y);
    put(hue * smoothstep(px, -px, d), .85 * smoothstep(b * .7, 0., d) * step(0., t) * step(t, 1.));
  } else if (kind > 7.5) {
    put(vec3(0.), smoothstep(1., .45, length(vShade)));
  } else {
    float y = v.y / b * .5 + .5, n = n2(vec2(v.x * 5., v.y * 4. - a * 5.)) * .6 + n2(vec2(v.x * 11., v.y * 8. - a * 9.)) * .4, w = .8 * (1. - y) * smoothstep(-.05, .22, y);
    float f = smoothstep(0., .35, w - abs(v.x / b * 1.5 + (n - .5) * y * 1.4) - n * y * .5); put(mix(vec3(2.4, .55, .08), vec3(3.2, 2.1, .7), f * (1.2 - y)) * f, f * .5);
  }
}`

export interface Mark {
  x: number
  y: number
  z: number
  /** 가로로 놓인 축을 돌린 각 (땅에서는 +x에서 +z 쪽으로, 선 판에서는 반시계로) */
  turn?: number
  /** 판의 가로 · 세로의 반 (미터) */
  w: number
  h: number
  shape: readonly [number, number, number, number]
  hue: Hue
  alpha?: number
  /** 카메라 쪽으로 이만큼 당겨 그린다 (미터): 가까이 겹친 것 위로 올라온다 */
  near?: number
}

/** 한 장에 수백 번 부르므로 배열을 새로 만들지 않고 바로 적는다 */
function write(to: THREE.InstancedBufferAttribute, i: number, x: number, y: number, z: number, w: number) {
  const a = to.array
  a[i] = x
  a[i + 1] = y
  a[i + 2] = z
  a[i + 3] = w
}

export class Marks {
  /** 선과 띠의 굵기에 곱하는 값 (land.ts viewOf 의 pen) */
  static readonly pen = { value: 1 }
  /** 함께 두를 알약들: 한쪽 끝과 거기서 다른 끝까지 (x, z), 반지름, 그 수 */
  static readonly weld = { at: { value: new Float32Array(WELD * 4) }, r: { value: new Float32Array(WELD) }, n: { value: 0 } }
  readonly mesh: THREE.Mesh
  private readonly geo = new THREE.InstancedBufferGeometry()
  private readonly attrs: THREE.InstancedBufferAttribute[]
  private n = 0

  constructor(flat: boolean, private readonly cap: number, order: number) {
    const plane = new THREE.PlaneGeometry(2, 2)
    this.geo.setAttribute('position', plane.getAttribute('position'))
    this.geo.setIndex(plane.getIndex())
    this.attrs = ['at', 'box', 'shape', 'hue'].map((name) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage)
      this.geo.setAttribute(name, a)
      return a
    })
    this.mesh = new THREE.Mesh(
      this.geo,
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3, vertexShader: VERTEX(flat), fragmentShader: FRAGMENT, uniforms: { uPen: Marks.pen, uWeld: Marks.weld.at, uWeldR: Marks.weld.r, uWelds: Marks.weld.n }, side: THREE.DoubleSide,
        transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      }),
    )
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = order
  }

  add(m: Mark) {
    if (this.n >= this.cap) return
    const i = this.n++ * 4
    const turn = m.turn ?? 0
    const [at, box, shape, hue] = this.attrs
    write(at!, i, m.x, m.y, m.z, m.near ?? 0)
    write(box!, i, turn ? Math.cos(turn) : 1, turn ? Math.sin(turn) : 0, m.w, m.h)
    write(shape!, i, m.shape[0], m.shape[1], m.shape[2], m.shape[3])
    write(hue!, i, m.hue[0], m.hue[1], m.hue[2], m.alpha ?? 1)
  }

  /** 채운 것을 올려 보내고 비운다 */
  send() {
    this.geo.instanceCount = this.n
    this.mesh.visible = this.n > 0
    if (!this.n) return
    for (const a of this.attrs) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, this.n * 4)
      a.needsUpdate = true
    }
    this.n = 0
  }
}

/** 묶음들을 함께 건넨다. shade 는 가장 먼저 그려 예고와 베기를 가리지 않는다: 주인공 뒤의 그늘과 적이 삼킨 유물의 빛 */
export interface Lights {
  shade: Marks
  ground: Marks
  air: Marks
}
