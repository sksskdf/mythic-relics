import * as THREE from 'three'

import type { Cue } from '../audio/audio'
import { FIST_GUESS } from '../data/fist'
import { RELICS } from '../data/relics'
import type { GrowEvent, GrowView } from '../game/fist-cue'
import type { ShardId } from '../game/shards'
import type { Painter } from './draw'
import { Storm, type Ground } from './gods'
import { TINT } from './grow-art'
import { drawGhost, drawShard, middle } from './grow-book'
import { Dirt, EARTH } from './intro/dirt'
import { DEEP, GOLD, Marks, RISE, SHAPE, type Lights, type Spot } from './marks'
import { clamp, lerp, smoothstep } from './models/clay'
import { LIGHT, type Framing, type GroundPicture, type Stand } from './shard-light'

/**
 * 땅에 솟은 조각 (#375): 셋이 빛기둥과 이름으로 서고, 고르는 동안 그 둘레만 밝게 남는다. 큰 몬스터의 가슴에 박힌 마지막 조각과, 떨어져 금빛 기둥 안에 선 것도 여기서 그린다.
 *   const shards = new ShardGround(painter, land)   // painter.warm() 보다 먼저
 *   shards.update(events, view, dt)                 // 규칙이 한 걸음 나아간 뒤마다. 세상이 선 동안에도 부른다
 *   shards.draw(eye, chest, body)                   // 장마다 한 번, painter.draw 앞. eye 의 가운데는 흔들림을 더한 것이다
 * 시계는 둘이다. 대목 안의 것은 view.t 로, 사건 뒤에 이어 가는 것은 dt 로 센다: 신이 되는 1.6초 동안 view.t 는 서 있다.
 * 자리는 모두 「발치와, 거기서 화면의 위쪽으로 몇 미터」로 센다(up). 판이 발치의 깊이에 서야 주인공이 앞에 온다.
 */

const IDS = ['mjolnir', 'megingjord', 'aegis', 'hermes', 'nike'] as const satisfies readonly ShardId[]

// ===== 값 =====
/** 문양의 가운데가 땅에서 뜬 높이와 반 크기 (미터). 화살표도 여기를 가리킨다 */
export const EMBLEM = { up: 0.95, half: 0.72 }
/** 문양의 가운데가 발치에서 화면으로 얼마나 위인가 */
const HIGH = EMBLEM.up * RISE
/** 온 모양, 모은 토막, 달아오른 토막 둘레의 번짐 (짙기) */
const SEEN = { ghost: 0.8, had: 0.42, halo: 0.42 / EMBLEM.half }
/** 다 솟은 문양의 아래쪽을 앞으로 기울이는 깊이 (미터): 가장 커진 허리띠의 끝이 발치에서 0.25m 아래까지 온다 */
const LEAN = 0.5
/** 제 빛깔의 기둥: 발치에서의 높이, 키, 너비의 반 (화면의 미터) */
const BEAM = { foot: HIGH - 0.72, tall: 3.1, wide: 0.95 }
/** 다가갔을 때와 머무는 동안 밝아지고 커지는 몫. 화면에서는 눌려서, 다가간 것이 다섯에 하나쯤 밝아 보인다 */
const WARM = { near: 0.75, hold: 0.4, grow: 0.18, ease: 0.15 }
/** 다 머물렀을 때 문양이 커져 있는 배수: 책으로 날아가는 조각이 이 크기로 떠난다 */
export const HELD = 1 + WARM.grow
/** 떠 있는 문양의 흔들림 (미터) */
const bobbing = (age: number, turn = 0) => Math.sin(age * 2.6 + turn * 2) * 0.05
/** 이름: 문양의 가운데에서 아래로, 위쪽 조각은 위로 (화면의 미터). back 은 위쪽 조각으로 치는 거리 (땅의 미터) */
const NAME = { below: 1.32, above: 1.2, back: 0.25, px: 25, edge: 4 }
/** 이름의 너비: 굵은 프리텐다드에서 글자 크기의 몇 배인가 */
const WIDE: Readonly<Record<ShardId, number>> = { mjolnir: 2.6, megingjord: 4.3, aegis: 3.5, hermes: 6.3, nike: 4.6 }
/** 고르는 동안의 어둠: 짙기, 켜지는 시간, 구멍 */
const DARK = { deep: 0.8, on: 0.4, hero: { up: 0.95, r: 1.7 }, shard: { down: 0.3, r: 1.9 } }
/** 신이 되는 순간의 어둠 (scenes.ts 의 open): 켜지는 시간, 걷히기 시작하는 때(등의 책에 두 문양이 켜진 다음이다), 머리 위에 펼쳐지는 책의 구멍 */
const RITE = { deep: 0.9, on: 0.2, off: 1.45, up: 2.3, back: 0.4, r: 2.6 }
/** 발치에 눕는 빛을 카메라 쪽으로 당기는 깊이 (미터). feel.ts 의 유물 기둥과 같다: 0.1이면 솟은 땅에 묻혀 빛이 곧은 금으로 잘린다 */
const FOOT = 0.3
/** 가라앉기: 기다렸다가 다 드는 때 */
const DOWN = { from: FIST_GUESS.linger, to: FIST_GUESS.linger + FIST_GUESS.sink }
/** 큰 몬스터의 가슴에 박힌 토막: 반 크기, 카메라 쪽으로 당기는 깊이(0.9면 짚에 묻히고 1.3부터 다섯 유물이 다 드러난다), 모를 때의 높이, 걸음의 사이 (초), 걷는다고 치는 빠르기 (1초에 미터) */
const CORE = { half: 0.62, near: 1.6, up: 1.75, pace: 0.6, first: 0.25, moves: 0.4 }
/** 떨어지며 튀어 오르는 높이. 쓰러진 뒤 조각이 놓이기를 기다려 주는 시간 (초) */
const HOP = 2.6
const LATE = 0.5
/** 쓰러져 보일 때(bigDown)를 기다리며 조각을 가슴에 쥐고 있는 시간. 다 되면 온 것으로 친다. 날이 닿는 데 0.08초가 든다 (feel.ts) */
const HOLD = 0.2
/** 떨어진 조각의 금빛 기둥: 서고 사라지는 시간, 반 길이, 세 줄기의 너비와 짙기. back 은 발치의 깊이로 물리는 거리다 */
const GILT = { ease: 0.35, tall: 7, back: -4.2, strands: [[0.75, 0.16], [0.4, 0.2], [0.08, 0.6]] as const }
/** 몬스터를 미는 빛의 고리 */
const WAVE = { r: 5.2, wide: 0.3, life: 0.7 }
/** 그리는 차례: 어둠은 현자의 그늘(2.1) 뒤, 유물의 빛(2.2) 앞이다. 유물의 빛 · 적의 예고(4) · 탄(5)은 어둠이 덮지 않는다 */
const ORDER = { veil: 2.15, foot: 2.25, plate: 2.65, air: 2.7 }

/** 가슴의 조각과 책의 빈칸이 함께 빛나는 박자 (0.1에서 1) */
export const beat = (t: number) => 0.55 + 0.45 * Math.sin(7 * t)
const ramp = (a: number, b: number, x: number) => clamp((x - a) / (b - a))

// ===== 화면의 자리 =====
/** 화면의 가로와 세로 (미터). 어느 두 점의 차이만 뜻이 있다 */
export interface Flat {
  u: number
  v: number
}
export const flat = (p: Spot): Flat => ({ u: p.x, v: p.y * RISE - p.z * DEEP })
/** 문양의 가운데가 화면에서 서는 데 */
export const heart = (foot: Spot): Flat => flat({ ...foot, y: foot.y + EMBLEM.up })
/** 발치에서 화면의 위쪽으로 s 미터. 카메라와 나란한 한 깊이 위를 오르내린다 */
const up = (p: Spot, s: number): Spot => ({ x: p.x, y: p.y + s * RISE, z: p.z - s * DEEP })
/** 화면의 크기(픽셀)와 보이는 넓이 */
export type Glass = Pick<Framing, 'cx' | 'cz' | 'half'> & { w: number; h: number }
export interface Label extends Flat {
  id: ShardId
  /** 글자가 차지하는 너비와 높이의 반 (미터), 글자의 크기 (픽셀) */
  hw: number
  hh: number
  px: number
}
/** 그 조각의 이름을 위에 두나: 주인공보다 위쪽에 솟았으면 그렇다. 아래에 두면 걸어가는 동안 글자가 몸을 덮는다 */
export const above = (foot: { z: number }, hero: { z: number }) => foot.z < hero.z - NAME.back
/** 이름이 놓이는 자리. 화면 옆으로 나가면 안쪽으로 밀고, 문양의 가운데가 화면 밖이면 없다 */
export function nameAt(id: ShardId, foot: Spot, high: boolean, { w, h, half, cx, cz }: Glass): Label | null {
  const [at, eye] = [heart(foot), flat({ x: cx, y: 0, z: cz })]
  const meter = w / 2 / half.x
  if (Math.abs(at.u - eye.u) > half.x || Math.abs(at.v - eye.v) > h / 2 / meter) return null
  const px = NAME.px * Math.max(0.8, Math.min(w / 1280, h / 720))
  const [hw, hh] = [(WIDE[id] * px) / meter / 2, px / meter / 2]
  const room = half.x - hw - NAME.edge / meter
  return { id, u: eye.u + clamp(at.u - eye.u, -room, room), v: at.v + (high ? NAME.above : -NAME.below), hw, hh, px }
}

// ===== 조각과 기둥의 판 =====
/** 그림판의 칸: 유물마다 한 줄. 온 모양, 토막 셋, 달아오른 토막 셋, 그리고 번진 빛 셋(반 크기) */
const CELL = 256
/** 칸의 반이 문양의 반의 몇 배인가: 줄의 끝과 번진 빛이 다 들어간다 */
const ROOM = { art: 1.25, halo: 1.9 }
const TILE = { ghost: 0, cold: 1, hot: 4, halo: 7 }
const PLATE = { w: CELL * 8, h: CELL * IDS.length }
function bake() {
  const c = Object.assign(document.createElement('canvas'), { width: PLATE.w, height: PLATE.h })
  const g = c.getContext('2d')!
  IDS.forEach((id, row) => {
    const mid = (col: number) => [(col + 0.5) * CELL, (row + 0.5) * CELL, CELL / 2 / ROOM.art] as const
    drawGhost(g, id, ...mid(TILE.ghost), 1)
    for (const i of [0, 1, 2]) {
      for (const [col, bright] of [[TILE.cold, 1], [TILE.hot, 2]] as const) {
        const [x, y, size] = mid(col + i)
        drawShard(g, id, i, x, y, size, bright)
      }
      // 번진 빛은 흐려서 반 크기로 넉넉하다. 토막의 금 밖으로는 번지지 않는다: 이웃한 토막은 아직 없는 것이다
      const half = CELL / 4
      const size = half / ROOM.halo
      g.save()
      g.shadowColor = TINT[id].glow
      g.shadowBlur = SEEN.halo * size
      const [x, y] = [TILE.halo * CELL + (i % 2) * half * 2 + half, row * CELL + (i >> 1) * half * 2 + half]
      // 두 번 겹친다: 한 번으로는 확정한 그림보다 옅다
      for (let n = 0; n < 2; n++) drawShard(g, id, i, x, y, size, 2)
      g.restore()
    }
  })
  const t = new THREE.CanvasTexture(c)
  Object.assign(t, { flipY: false, premultiplyAlpha: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 1 })
  return t
}
const TILES = { value: null as THREE.Texture | null }

/** 화면에 나올 빛깔을 그 빛깔이 되는 빛의 세기로 바꾼다: 마지막 셈(draw.ts 의 tone)을 거꾸로 푼다. 식과 붙드는 값은 powers.ts 의 shine 과 같다: 빨강을 다 풀면 허리띠가 주인공의 옷처럼 붉어진다 */
const OPEN = /* glsl */ `
vec3 open(vec3 c){
  vec3 y = min(vec3(.86, .93, .93), mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)));
  vec3 p = 2.35 - 2.2 * y, q = .09 - .62 * y; return (-q + sqrt(q * q + .64 * p * y)) / (2. * p) / .62;
}`
const plate = {
  vertexShader: /* glsl */ `
attribute vec4 at, box, tile, hue; attribute float lean; varying vec2 q, uvs; varying vec4 vHue; varying vec2 vLook;
void main(){
  // at: 자리와 카메라 쪽으로 당긴 깊이 / box: 가로 · 세로의 반, 짙기, 더 밝게 / tile: 그림판의 네모 / hue: 빛깔과 종류 (그림 0, 기둥 1, 번진 빛 -1)
  // 다 솟은 문양의 끝은 발치보다 조금 아래로 내려온다: 그 아래쪽만 앞으로 기울여야 땅에 안 잘린다
  q = position.xy; uvs = tile.xy + (vec2(q.x, -q.y) * .496 + .5) * tile.zw; vLook = box.zw; vHue = hue;
  vec3 w = at.xyz + vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * q.x * box.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * q.y * box.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); gl_Position.z += projectionMatrix[2][2] * (at.w + lean * (.5 - .5 * q.y));
}`,
  fragmentShader: /* glsl */ `
uniform sampler2D tTiles; varying vec2 q, uvs; varying vec4 vHue; varying vec2 vLook; layout(location = 0) out highp vec4 o;
${OPEN}
void main(){
  if (vHue.w > .5) {
    // 빛기둥 (story/screen.ts 의 beam): 가운데가 밝고, 옆과 위와 발치로 부드럽게 없어진다. 뒤를 가리지 않는다
    float x = abs(q.x), high = q.y * .5 + .5, foot = min(1., high / (.1 * sqrt(max(.05, 1. - x * x))));
    float side = .7 * max(0., 1. - pow(x / .72, 4.)) + .5 * exp(-x * x / .04);
    o = vec4(open(vHue.rgb * .59 * side * pow(max(0., 1. - high), 1.15) * foot * foot * vLook.x) * vLook.y, 0.); return;
  }
  vec4 c = texture(tTiles, uvs); float a = c.a * vLook.x;
  // 번진 빛의 가장자리는 옅어서, 그림판의 8비트 빛깔을 되나누면 무지개 띠가 진다: 짙기만 읽고 빛깔은 받은 것을 쓴다
  // 짙기는 화면의 빛깔에 곱한 뒤에 푼다: 푼 빛에 곱하면 옅은 데가 제 빛깔보다 붉고 푸르게 뜬다
  o = vec4(open((vHue.w < -.5 ? vHue.rgb : clamp(c.rgb / max(c.a, 1e-3), 0., 1.)) * a) * vLook.y, a);
}`,
}
/** 미리 곱한 불투명도로 섞는다. painter.add 가 이 위에 앞뒤 차례(알파)를 지키는 섞기를 얹는다 */
const BLEND = { glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]

class Plates {
  readonly mesh: THREE.Mesh
  private readonly geo = new THREE.InstancedBufferGeometry()
  private readonly attrs: THREE.InstancedBufferAttribute[]
  n = 0
  constructor(private readonly cap: number) {
    const plane = new THREE.PlaneGeometry(2, 2)
    this.geo.setAttribute('position', plane.getAttribute('position'))
    this.geo.setIndex(plane.getIndex())
    this.attrs = ['at', 'box', 'tile', 'hue', 'lean'].map((name) => {
      const wide = name === 'lean' ? 1 : 4
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * wide), wide).setUsage(THREE.DynamicDrawUsage)
      this.geo.setAttribute(name, a)
      return a
    })
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({ ...plate, ...BLEND, uniforms: { tTiles: TILES } }))
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = ORDER.plate
    this.mesh.visible = false
  }
  private put(...rows: number[][]) {
    if (this.n >= this.cap) return
    rows.forEach((row, i) => this.attrs[i]!.set(row, this.n * row.length))
    this.n++
  }
  tile(id: ShardId, tile: keyof typeof TILE, i: number, p: Spot, half: number, alpha: number, bright = 1, near = 0, lean = 0) {
    if (alpha <= 0) return
    const [row, halo] = [IDS.indexOf(id) / IDS.length, tile === 'halo']
    const [side, x, y] = halo ? [CELL / 2, TILE.halo * CELL + ((i % 2) * CELL) / 2, ((i >> 1) * CELL) / 2] : [CELL, (TILE[tile] + i) * CELL, 0]
    const r = half * (halo ? ROOM.halo : ROOM.art)
    this.put([p.x, p.y, p.z, near], [r, r, alpha, bright], [x / PLATE.w, row + y / PLATE.h, side / PLATE.w, side / PLATE.h], halo ? [...rgb(TINT[id].glow), -1] : [0, 0, 0, 0], [lean])
  }
  beam(id: ShardId, foot: Spot, k: number, bright: number) {
    const tall = BEAM.tall * k
    const p = up(foot, BEAM.foot + tall / 2)
    this.put([p.x, p.y, p.z, 0], [BEAM.wide, tall / 2, k, bright], [0, 0, 0, 0], [...rgb(TINT[id].fill), 1], [0])
  }
  send() {
    this.geo.instanceCount = this.n
    this.mesh.visible = this.n > 0
    for (const a of this.n ? this.attrs : []) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, this.n * a.itemSize)
      a.needsUpdate = true
    }
    this.n = 0
  }
}

// ===== 어둠 =====
/** 구멍의 수: 주인공, 조각 셋, 펼쳐진 책 */
const HOLES = 5
/** 화면을 덮는 판 하나. 구멍마다 반지름의 절반부터 옅어진다 (story/screen.ts) */
class Veil {
  readonly mesh: THREE.Mesh
  private readonly u = { uHalf: { value: new THREE.Vector2(1, 1) }, uDark: { value: 0 }, uHole: { value: Array.from({ length: HOLES }, () => new THREE.Vector4(0, 0, 1, 0)) } }
  constructor() {
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        ...BLEND, uniforms: this.u, depthTest: false,
        vertexShader: 'uniform vec2 uHalf; varying vec2 p; void main(){ p = position.xy * uHalf; gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader: /* glsl */ `
uniform vec4 uHole[${HOLES}]; uniform float uDark; varying vec2 p; layout(location = 0) out highp vec4 o;
void main(){
  float a = uDark; for (int i = 0; i < ${HOLES}; i++) a *= 1. - uHole[i].w * clamp((uHole[i].z - length(p - uHole[i].xy)) / (uHole[i].z * .5), 0., 1.);
  o = vec4(vec3(.0025, .006, .019) * a, a);
}`,
      }),
    )
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = ORDER.veil
    this.mesh.visible = false
  }
  put({ deep, holes }: Shade, eye: Framing) {
    this.mesh.visible = deep > 0
    if (deep <= 0) return
    const mid = flat({ x: eye.cx, y: 0, z: eye.cz })
    this.u.uHalf.value.set(eye.half.x, eye.half.z * DEEP)
    this.u.uDark.value = deep
    this.u.uHole.value.forEach((v, i) => {
      const o = holes[i]
      if (o) v.set(o.u - mid.u, o.v - mid.v, o.r, o.k)
      else v.set(0, 0, 1, 0)
    })
  }
}

// ===== 이름 =====
const LAYER = `position:fixed;inset:0;overflow:hidden;contain:strict;pointer-events:none;font-family:var(--type,Pretendard,-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Noto Sans KR','Malgun Gothic',sans-serif);font-weight:700;line-height:1;white-space:nowrap;text-shadow:0 0 5px #03070f,0 0 5px #03070f`
/** 안 쓰는 이름: 눈에는 없고 칠해 둔 것은 남는다. 0이면 크롬이 칠한 것을 버려서, 셋이 솟는 순간 글자를 다시 칠하느라 숲까지 멎는다 */
const HIDDEN = '0.001'
/** 화면의 글이라 그림을 작게 그리는 기기에서도 또렷하다 */
class Names {
  private layer: HTMLElement | undefined
  private readonly all = new Map<ShardId, HTMLElement>()
  show(list: readonly (Label & { alpha: number })[], eye: Framing) {
    if (typeof document === 'undefined' || (!list.length && !this.all.size)) return
    if (!this.layer) {
      this.layer = Object.assign(document.createElement('div'), { className: 'shard-names', ariaHidden: 'true' })
      this.layer.style.cssText = LAYER
      document.querySelector('canvas')!.after(this.layer)
    }
    for (const [id, el] of this.all)
      if (!list.some((n) => n.id === id)) el.style.opacity = HIDDEN
    const [meter, mid] = [innerWidth / 2 / eye.half.x, flat({ x: eye.cx, y: 0, z: eye.cz })]
    const round = (n: number) => Math.round(n * devicePixelRatio) / devicePixelRatio
    for (const { id, u, v, px, alpha } of list) {
      let el = this.all.get(id)
      if (!el) {
        el = this.layer.appendChild(Object.assign(document.createElement('b'), { textContent: RELICS[id].name }))
        this.all.set(id, el)
      }
      el.style.cssText = `position:absolute;left:0;top:0;will-change:transform;font-size:${px.toFixed(1)}px;color:${TINT[id].hot};-webkit-text-stroke:${(px * 0.24).toFixed(1)}px #050a14;paint-order:stroke fill;opacity:${Math.max(+HIDDEN, alpha).toFixed(3)};transform:translate(${round(innerWidth / 2 + (u - mid.u) * meter)}px,${round(innerHeight / 2 - (v - mid.v) * meter)}px) translate(-50%,-50%)`
    }
  }
}

// ===== 이번 장에 그릴 것 =====
/** 선 조각 하나 */
export interface Risen {
  id: ShardId
  part: number
  /** 발치 (미터) */
  foot: Spot
  /** 솟은 정도, 꺼진 정도 (0에서 1) */
  k: number
  gone: number
  /** 문양의 가운데가 발치에서 화면으로 올라간 높이 (미터), 반 크기 */
  high: number
  size: number
  /** 다가가서 더 밝은 몫 */
  bright: number
  /** 떨어진 마지막 하나인가 */
  lone: boolean
}
/** 몬스터의 가슴이나 허공에 있는 토막 */
export interface Loose {
  id: ShardId
  part: number
  at: Spot
  size: number
  near: number
}
export interface Shade {
  deep: number
  holes: (Flat & { r: number; k: number })[]
}
export interface Frame {
  risen: Risen[]
  loose: Loose | null
  /** 달아오른 토막 둘레의 번짐 */
  glow: number
  /** 떨어진 조각의 금빛 기둥: 짙기와 키. 꺼질 때는 키를 두고 옅어지기만 한다 */
  gilt: { foot: Spot; k: number; tall: number } | null
  shade: Shade
  names: (Label & { alpha: number })[]
}
const EMPTY: Frame = { risen: [], loose: null, glow: 1, gilt: null, shade: { deep: 0, holes: [] }, names: [] }

/** 조각마다 처음 본 장에 정하고 끝까지 두는 것: 솟는 차례, 이름을 두는 쪽, 다가간 티 */
interface Own {
  x: number
  y: number
  turn: number
  high?: boolean
  warm: { from: number; near: boolean; t: number }
}
/** 그려진 큰 몬스터의 가슴. back 은 그 몸을 깊이로 물려 그린 거리다 */
type Chest = Spot & { back?: number }
type View = Pick<GrowView, 'phase' | 't' | 'spots' | 'big'>
const AWAY: View = { phase: 'away', t: 0, spots: [], big: null }

export class ShardGround implements GroundPicture {
  /** 이번에 낼 소리와 그 높이. 꺼내 간 쪽이 비운다 */
  readonly sounds: [Cue, number][] = []
  /** 이번 장에 그린 것: 시험과 점검 페이지가 읽는다 */
  frame: Frame = EMPTY
  private view: View = AWAY
  private readonly own = new Map<ShardId, Own>()
  /** 솟기 시작한 뒤 흐른 초: 흔들림이 대목을 넘어 이어진다 */
  private age = 0
  /** 신이 된 뒤 흐른 초 */
  private rite = Infinity
  /** 아직 안 낸 흙먼지와 빛의 고리 */
  private dusts: { x: number; z: number; wait: number }[] = []
  private wave: number | null = null
  /** 지난 장의 가슴, 그 뒤 흐른 초, 걷고 있나, 다음 걸음까지 */
  private chest: Chest | null = null
  private since = 0
  private walks = false
  private tread = CORE.first
  /** 떨어지는 조각이 떠난 자리와 그 뒤 흐른 초 */
  private from: { at: Chest; t: number } | null = null
  /** 큰 몬스터가 아직 서 보여서 조각을 가슴에 쥐고 있나 (#386): 쥔 모습과 그 뒤 흐른 초. 가슴의 자리는 chest 에 그대로 있다 */
  private kept: { view: View; t: number } | null = null
  /** 집힌 뒤 옅어지는 금빛 기둥 */
  private left: { foot: Spot; k: number; t: number } | null = null
  private trial = false

  private readonly storm: Storm
  private readonly dirt: Dirt
  private readonly veil = new Veil()
  private readonly plates = new Plates(32)
  private readonly names = new Names()
  /** 발밑의 빛과 고리 · 기둥의 세 줄기와 흙먼지. 데모의 판(lights)은 차면 말없이 버려서 나눠 쓰지 않는다 */
  private readonly lights = { ground: new Marks(true, 32, ORDER.foot), air: new Marks(false, 96, ORDER.air) }

  constructor(
    painter: Pick<Painter, 'add'>,
    private readonly land: Ground,
  ) {
    this.storm = new Storm(land)
    this.dirt = new Dirt(land)
    if (typeof document !== 'undefined') TILES.value ??= bake()
    for (const m of this.meshes) painter.add(m)
  }
  private get meshes() {
    return [this.veil.mesh, this.plates.mesh, this.lights.ground.mesh, this.lights.air.mesh]
  }
  /** 이번 장에 화면을 흔들 세기 */
  get quake() {
    return Math.min(1, this.dirt.quake)
  }

  update(shown: readonly { type: string }[], view: GrowView, dt: number) {
    const last = this.view
    this.later(dt)
    // 같은 물건을 고쳐 가며 주니 값을 베낀다
    const told: View = { phase: view.phase, t: view.t, spots: view.spots.map((s) => ({ ...s })), big: view.big && { ...view.big } }
    for (const e of shown as readonly GrowEvent[]) this.hear(e, last)
    const now = (this.view = this.keep(told, last, dt))
    if (now.phase === 'away') this.own.clear()
    this.age = now.phase === 'rise' ? now.t : now.phase === 'up' ? FIST_GUESS.rise + (now.spots.length - 1) * FIST_GUESS.stagger + now.t : now.phase === 'sink' ? this.age + dt : 0
    for (const id of [...this.own.keys()]) if (!now.spots.some((s) => s.id === id)) this.own.delete(id)
    now.spots.forEach((s, turn) => {
      const had = this.own.get(s.id)
      if (!had || had.x !== s.x || had.y !== s.y) this.own.set(s.id, { x: s.x, y: s.y, turn, warm: { from: s.near ? 1 : 0, near: s.near, t: WARM.ease } })
      else if (had.warm.near !== s.near) had.warm = { from: warmth(had.warm), near: s.near, t: 0 }
      else had.warm.t += dt
    })
    // 규칙은 쓰러진 다음 걸음에 조각을 놓기도 한다
    if (now.spots.length !== 1 && this.from && this.from.t > LATE) this.from = null
    if (this.kept) this.walks = false
    else if (now.big) this.tramp(dt)
    else Object.assign(this, { chest: null, walks: false, tread: CORE.first })
  }
  /** 규칙은 큰 몬스터를 치우고 조각을 놓았는데 쓰러졌다는 사건이 아직이면, 지난 모습을 쥐고 있는다. 돌려주는 것이 이번에 그릴 모습이다 */
  private keep(told: View, last: View, dt: number): View {
    const [s, was] = [told.spots[0], this.kept]
    this.kept = null
    if (told.big || told.spots.length !== 1) return told
    if (last.big && !this.from) {
      const t = was ? was.t + dt : 0
      if (t < HOLD - 1e-9) return (this.kept = { view: last, t }).view
      this.fell(this.foot(s!))
    }
    // 쥐고 있었으면 지금부터, 아니면 규칙이 놓은 때부터 튀어 오른다
    if (this.from && (was || last.spots.length !== 1)) this.from.t = was ? 0 : told.t
    return told
  }
  /** 큰 몬스터가 쓰러져 보인다: 가슴의 조각이 거기서 떠나고 땅이 울린다 */
  private fell({ x, y, z }: Spot) {
    this.from = { at: this.chest ?? { x, y: y + CORE.up, z }, t: 0 }
    this.dirt.shake(1)
    this.dirt.puff(x, z, 26, EARTH, 3.6, 0.4, 1.6)
  }
  /** 사건 뒤에 이어 가는 것들을 dt 만큼 흘린다 */
  private later(dt: number) {
    this.storm.update(dt, { x: 0, z: 0 })
    this.dirt.fade(dt)
    this.rite += dt
    this.since += dt
    if (this.from) this.from.t += dt
    if (this.wave !== null) this.wave += dt
    if (this.left && (this.left.t += dt) >= GILT.ease) this.left = null
    for (const d of this.dusts) if ((d.wait -= dt) <= 1e-9) this.dirt.puff(d.x, d.z, 12, EARTH, 2, 0.28, 1.4)
    this.dusts = this.dusts.filter((d) => d.wait > 1e-9)
    this.dirt.step(dt)
  }
  private hear(e: GrowEvent, last: View) {
    if (e.type === 'shardRise') {
      this.sounds.push(['chest', e.again ? 0.8 : 1])
      // 몬스터는 셋이 솟을 때 밀린다. 테두리가 찰 때(rimFull)가 아니다
      if (e.spots.length > 1) this.wave = 0
      if (!this.from) this.dusts.push(...e.spots.map((s, i) => ({ ...this.land.at(s.x, s.y), wait: i * FIST_GUESS.stagger })))
    } else if (e.type === 'bigDown') {
      // 기다리다 못해 먼저 튀어 올랐으면 다시 떠나지 않는다
      if (!this.from) this.fell(this.foot(e))
    } else if (e.type === 'shardTake') {
      const lone = last.spots.length === 1 && last.phase !== 'sink' && last.spots[0]!
      if (lone) this.left = { foot: this.foot(lone), k: this.stands(last), t: 0 }
    } else if (e.type === 'bookGod' && e.god) this.rite = 0
  }
  /** 큰 몬스터가 걷는 동안 걸음마다 땅이 울린다 */
  private tramp(dt: number) {
    const at = this.chest
    if (!at || !this.walks || (this.tread -= dt) > 0) return
    this.tread += CORE.pace
    this.dirt.shake(0.85)
    this.dirt.puff(at.x, at.z, 22, EARTH, 4.6, 0.34)
    this.sounds.push(['slam', 0.7])
  }
  private foot({ x, y }: { x: number; y: number }): Spot {
    const p = this.land.at(x, y)
    return { ...p, y: this.land.height(p.x, p.z) }
  }

  draw(eye: Framing, chest: Chest | null, body?: Stand) {
    const hero = body ?? this.ground(eye.cx, eye.cz + 0.9)
    if (this.view.big && !this.kept && this.since > 0) {
      const was = this.chest
      this.walks = !!was && !!chest && Math.hypot(chest.x - was.x, chest.z - was.z) > CORE.moves * this.since
      this.chest = chest && { x: chest.x, y: chest.y, z: chest.z, back: chest.back }
      this.since = 0
    }
    const glass = { ...eye, w: typeof innerWidth === 'undefined' ? 1280 : innerWidth, h: typeof innerHeight === 'undefined' ? 720 : innerHeight }
    this.frame = this.trial ? this.everything(glass, hero) : this.look(glass, hero, this.kept ? this.chest : chest)
    if (this.wave !== null) {
      this.storm.wave(hero.x, hero.z, WAVE.r, WAVE.wide, WAVE.life)
      this.storm.update(this.wave, hero)
      this.wave = null
    }
    this.paint(this.frame, eye)
  }
  private ground(x: number, z: number): Spot {
    return { x, y: this.land.height(x, z), z }
  }

  /** 지금의 모습에서 이번 장에 그릴 것을 정한다 */
  private look(glass: Glass, hero: Spot, chest: Chest | null): Frame {
    const { view, own } = this
    const [lone, sinks] = [view.spots.length === 1, view.phase === 'sink']
    // 늦게 떠났으면 규칙이 다 솟았다고 한 뒤에도 마저 난다
    const flies = lone && !sinks && this.from && (view.phase === 'rise' || this.from.t < FIST_GUESS.rise - 1e-6) && this.from
    const risen = flies || view.phase === 'away' ? [] : view.spots.map((s): Risen => {
      const { turn, warm } = own.get(s.id)!
      const k = view.phase === 'rise' ? smoothstep(turn * FIST_GUESS.stagger, turn * FIST_GUESS.stagger + FIST_GUESS.rise, view.t) : 1
      const gone = sinks ? smoothstep(DOWN.from, DOWN.to, view.t) : 0
      const bob = bobbing(this.age, turn) * k
      return {
        id: s.id, part: s.part, foot: this.foot(s), k, gone, lone,
        high: HIGH - (1 - k) * 1.1 - gone * 0.9 + bob, size: EMBLEM.half * (0.4 + 0.6 * k) * (1 + WARM.grow * s.hold), bright: 1 + WARM.near * warmth(warm) + WARM.hold * s.hold,
      }
    })
    const { big } = view
    const last = view.spots[0]
    const loose: Loose | null = flies ? this.fall(last!, flies.at) : big && chest ? { id: big.shard, part: big.part, at: held(chest, big.shard, big.part, CORE.half), size: CORE.half, near: CORE.near - (chest.back ?? 0) } : null
    const names = lone ? [] : risen.flatMap((r) => {
      const o = own.get(r.id)!
      const at = nameAt(r.id, r.foot, (o.high ??= above(r.foot, hero)), glass)
      return at ? [{ ...at, alpha: r.k * (1 - r.gone) }] : []
    })
    const { left } = this
    const gilt = lone && !sinks ? { foot: this.foot(last!), k: this.stands(view), tall: this.stands(view) } : left && { foot: left.foot, k: left.k * (1 - left.t / GILT.ease), tall: left.k }
    return { risen, loose, glow: big || lone ? 0.35 + 0.65 * beat(view.t) : 1, gilt, shade: this.shade(risen, hero), names }
  }
  /** 가슴에서 튀어 올라 제자리에 선다 */
  private fall(s: Pick<GrowView['spots'][number], 'id' | 'part' | 'x' | 'y'>, from: Chest): Loose {
    const k = smoothstep(0, FIST_GUESS.rise, this.from!.t)
    const size = lerp(CORE.half, EMBLEM.half, k)
    const [a, b] = [held(from, s.id, s.part, CORE.half), up(this.foot(s), HIGH + bobbing(this.age) * k)]
    const at = up({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k) }, HOP * Math.sin(Math.PI * k) * (1 - k))
    return { id: s.id, part: s.part, at, size, near: (CORE.near - (from.back ?? 0)) * (1 - k) }
  }
  /** 떨어진 조각의 기둥이 선 정도: 내려앉을 때부터 선다 */
  private stands({ phase, t }: View) {
    return phase === 'up' ? ramp(0, GILT.ease, this.from ? Math.min(t, this.from.t - FIST_GUESS.rise) : t) : 0
  }
  private shade(risen: readonly Risen[], hero: Spot): Shade {
    const { phase, t, spots } = this.view
    const three = spots.length < 2 ? 0 : phase === 'rise' ? ramp(0, DARK.on, t) : phase === 'up' ? 1 : phase === 'sink' ? 1 - ramp(spots.length > 2 ? DOWN.from : FIST_GUESS.fly, DOWN.to, t) : 0
    const god = this.rite < FIST_GUESS.calm ? RITE.deep * ramp(0, RITE.on, this.rite) * (1 - ramp(RITE.off, FIST_GUESS.calm, this.rite)) : 0
    const deep = DARK.deep * Math.max(three, god)
    if (deep <= 0) return EMPTY.shade
    const holes = [{ ...flat({ ...hero, y: hero.y + DARK.hero.up }), r: DARK.hero.r, k: 1 }]
    for (const r of risen) holes.push({ u: r.foot.x, v: heart(r.foot).v - DARK.shard.down, r: DARK.shard.r, k: r.k * (1 - r.gone) })
    if (god) holes.push({ ...flat({ x: hero.x, y: hero.y + RITE.up, z: hero.z - RITE.back }), r: RITE.r, k: 1 })
    return { deep, holes }
  }

  private paint({ risen, loose, glow, gilt, shade, names }: Frame, eye: Framing) {
    const { plates, lights } = this
    this.veil.put(shade, eye)
    for (const { id, foot, k, gone, bright, lone } of risen) {
      const on = k * (1 - gone)
      if (lone || on <= 0) continue
      const at = { x: foot.x, z: foot.z, hue: LIGHT[id], near: FOOT }
      lights.ground.add({ ...at, y: foot.y + 0.05, w: 1.5, h: 1.5, shape: [SHAPE.glow, 1.4, 1.5, 0], alpha: 0.5 * on * bright })
      lights.ground.add({ ...at, y: foot.y + 0.06, w: 1.2, h: 1.2, shape: [SHAPE.ring, 0.95, 0.055, 0], alpha: 0.95 * on })
      plates.beam(id, foot, on, bright)
    }
    // 뒤에 선 것부터: 붙어 선 둘은 앞의 것이 위에 온다
    for (const r of [...risen].sort((a, b) => a.foot.z - b.foot.z)) {
      const { id, part, size, bright, k, gone, lone } = r
      const at = up(r.foot, r.high)
      // 떨어진 것은 내려앉은 뒤에 나머지 모양이 비친다
      const rest = k * (1 - gone * 0.75) * (1 - ramp(0.85, 1, gone)) * (r.lone && gilt ? Math.max(this.from ? 0 : 1, gilt.k) : 1)
      const mine = k * (1 - gone * 0.75) * (1 - ramp(0.85, 1, gone))
      const lean = LEAN * ramp(0.85, 1, k) * (1 - ramp(0, 0.15, gone))
      plates.tile(id, 'ghost', 0, at, size, SEEN.ghost * rest, 1, 0, lean)
      // 떨어진 하나는 나머지를 비워 둔다: 책의 다른 칸이 다 찼다는 것은 책이 말한다
      for (let i = 0; i < (lone ? 0 : part); i++) plates.tile(id, 'cold', i, at, size, SEEN.had * rest, 1, 0, lean)
      this.torso(id, part, at, size, 0, mine, 1 - ramp(0, 0.35, gone), glow, bright, lean)
    }
    if (loose) this.torso(loose.id, loose.part, loose.at, loose.size, loose.near, 1, 1, glow, 1)
    if (gilt && gilt.k > 0) this.gild(gilt)
    this.storm.draw(lights as unknown as Parameters<Storm['draw']>[0])
    this.dirt.draw(lights as unknown as Lights)
    plates.send()
    lights.ground.send()
    lights.air.send()
    this.names.show(names, eye)
  }
  /** 이번 토막 하나: 식은 것 위에 달아오른 것을 얹는다 */
  private torso(id: ShardId, i: number, at: Spot, size: number, near: number, alpha: number, heat: number, glow: number, bright: number, lean = 0) {
    if (heat < 1) this.plates.tile(id, 'cold', i, at, size, alpha, 1, near, lean)
    this.plates.tile(id, 'halo', i, at, size, alpha * heat * glow, bright, near, lean)
    this.plates.tile(id, 'hot', i, at, size, alpha * heat, bright, near, lean)
  }
  /** 하늘까지 선 금빛 기둥 (story/film.ts 의 pillar). 세 줄기는 발치의 깊이로 물린다: 그대로면 몸 앞을 지난다 */
  private gild({ foot: { x, y, z }, k, tall: high }: NonNullable<Frame['gilt']>) {
    const { ground, air } = this.lights
    ground.add({ x, y: y + 0.05, z, w: 1.6, h: 1.6, shape: [SHAPE.glow, 1.4, 1.6, 0], hue: GOLD, alpha: 0.6 * k, near: FOOT })
    ground.add({ x, y: y + 0.06, z, w: 1.2, h: 1.2, shape: [SHAPE.ring, 0.95, 0.05, 0], hue: GOLD, alpha: 0.9 * k, near: FOOT })
    const tall = GILT.tall * high
    for (const [wide, alpha] of GILT.strands) air.add({ x, y: y + tall * 1.1, z: z - 0.3, turn: Math.PI / 2, w: tall, h: wide * 1.6, shape: [SHAPE.streak, tall, wide, 0], hue: GOLD, alpha: alpha * k, near: GILT.back })
  }

  clear() {
    Object.assign(this, { frame: EMPTY, view: AWAY, age: 0, rite: Infinity, dusts: [], wave: null, chest: null, since: 0, walks: false, tread: CORE.first, from: null, kept: null, left: null, trial: false })
    this.own.clear()
    this.sounds.length = 0
    this.storm.clear()
    Object.assign(this.dirt, { quake: 0, dust: [], rings: [] })
    for (const m of this.meshes) m.visible = false
    this.names.show([], { at: () => ({ x: 0, z: 0 }), cx: 0, cz: 0, half: { x: 1, z: 1 } })
  }
  /** 켜 두면 셋과 떨군 하나, 다섯 이름을 뜰 모습 그대로 화면 가운데에 그린다 */
  rehearse(on: boolean) {
    this.clear()
    this.trial = on
    if (on) this.wave = 0
  }
  private everything(glass: Glass, hero: Spot): Frame {
    const risen = IDS.map((id, i): Risen => {
      const a = (i / IDS.length) * Math.PI * 2
      return { id, part: i % 3, foot: this.ground(glass.cx + Math.cos(a) * 3.2, glass.cz + Math.sin(a) * 3.2), k: 1, gone: i ? 0 : 0.1, high: HIGH, size: EMBLEM.half, bright: 1.7, lone: false }
    })
    const mid = this.ground(glass.cx, glass.cz)
    const names = risen.flatMap((r, i) => {
      const at = nameAt(r.id, r.foot, i % 2 > 0, glass)
      return at ? [{ ...at, alpha: 1 }] : []
    })
    if (!this.dirt.dust.length) this.dirt.puff(mid.x, mid.z, 12, EARTH, 2, 0.28, 1.4)
    return { risen, loose: { id: 'megingjord', part: 2, at: { ...mid, y: mid.y + CORE.up }, size: CORE.half, near: CORE.near }, glow: 1, gilt: { foot: mid, k: 1, tall: 1 }, shade: this.trialShade(risen, hero), names }
  }
  private trialShade(risen: readonly Risen[], hero: Spot): Shade {
    return { deep: DARK.deep, holes: [{ ...flat(hero), r: DARK.hero.r, k: 1 }, ...risen.slice(0, 3).map((r) => ({ ...heart(r.foot), r: DARK.shard.r, k: 1 }))] }
  }
}
const warmth = ({ from, near, t }: Own['warm']) => lerp(from, near ? 1 : 0, ramp(0, WARM.ease, t))
/** 토막의 가운데가 p 에 오게 하는 문양의 가운데 */
function held(p: Spot, id: ShardId, i: number, size: number): Spot {
  const [u, v] = middle(id, i)
  return up({ ...p, x: p.x - u * size }, v * size)
}
