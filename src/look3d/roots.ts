import type { Material } from 'three'

import type { Run, Telegraph } from '../game/run'
import { Painter, type Batch } from './draw'
import { METER, type Land } from './land'
import { Marks, SHAPE, TEAL, type Hue, type Lights } from './marks'
import { clamp, lerp, rng, smoothstep, type Baked } from './models/clay'
import type { GroundModels } from './models/sage'
import type { Trial } from './sage'

/**
 * 현자의 기술이 땅에서 벌이는 일: 뿌리 덫, 바위, 땅 구르기, 내리찍기.
 * 규칙의 예고 하나가 땅 한 자리를 이루고, 때는 모두 그 예고에 남은 시간에서 읽는다: 뿌리가 솟는 걸음이 곧 맞는 걸음이다.
 * 위험한 자리의 테는 danger.ts 가 그린다. 여기서는 그 안에서 무엇이 오는지만 보이고, 금도 흙판도 그 테를 넘지 않는다.
 */

export type Skill = 'trap' | 'rocks' | 'stomp' | 'slam'
/** 기술 한 번과, 그때 나온 규칙의 예고들 */
export interface Cast {
  skill: Skill
  teles: readonly Telegraph[]
}

interface Spot {
  x: number
  y: number
  z: number
}
/** 그려진 현자가 선 자리와 보는 쪽 */
interface Stand extends Spot {
  yaw: number
}
/** 들리는 흙판: 붙어 있는 바깥 모서리의 자리, 바깥을 보는 각, 너비와 길이, 들리는 정도 */
interface Slab extends Spot {
  yaw: number
  w: number
  l: number
  k: number
}
interface Thorn extends Spot {
  yaw: number
  lean: number
  tall: number
}
/** 금의 한 토막: 굵은 밑에서 뾰족한 끝으로 간다. from · to 는 금이 자라는 동안 언제 벌어지나 (0~1) */
interface Crack extends Spot {
  turn: number
  half: number
  w: number
  from: number
  to: number
}
/** 예고 하나가 벌이는 땅 한 자리 */
interface Patch extends Spot {
  skill: Skill
  tele: Telegraph
  nth: number
  r: number
  /** 터진 뒤, 또는 터지지 않고 거둬진 뒤 흐른 시간 */
  after: number
  gone: number
  slabs: Slab[]
  thorns: Thorn[]
  cracks: Crack[]
  /** 바위가 뜯겨 나온 땅과, 손 위에 떠 있는 자리 (떠난 뒤에는 떠난 자리) */
  torn: Spot
  held: Spot
}

const TURN = Math.PI * 2
/** 바위가 닿아 드러난 속흙. 뿌리와 적의 불은 청록이다 */
const EARTH: Hue = [0.95, 0.5, 0.3]
const DARK: Hue = [0, 0, 0]
/** 금과 흙판이 닿는 데 (예고의 반지름에 대한 몫). 테는 덮지 않는다 */
const EDGE = 0.9
/** 터진 자리가 다 가라앉기까지, 거둬진 자리가 사라지기까지 (초) */
const LAST = { trap: 0.95, rocks: 1.3, stomp: 1.1, slam: 0.9 } as const
const TAKEN = 0.3

/** 바위가 손을 떠나는 때 (예고가 끝나기까지 남은 초). 차례로 오른손 · 왼손 · 오른손이 던진다 */
export const LOFT = 0.65
/** 바위가 땅에서 뜯겨 손 위까지 오르는 때 (예고가 뜬 뒤의 초) */
const LIFT = [
  { side: 1, from: 0.05, to: 0.33 },
  { side: -1, from: 0.05, to: 0.5 },
  { side: 1, from: 0.45, to: 0.82 },
] as const
/** 바위의 크기와, 땅에 닿았을 때 가운데의 높이: 아래 절반이 박힌다 (미터) */
const ROCK = 1.15
const SET = 0.3

/** 금이 달아오른 정도 (예고에 남은 초): 어둡게 갈라져 있다가 끝에 하얗게 단다 */
export const heat = (u: number) => (u > 0.6 ? 0.06 : u > 0.2 ? 0.06 * (0.5 / 0.06) ** ((0.6 - u) / 0.4) : lerp(1, 0.5, clamp(u / 0.2)))
/** 뿌리가 솟은 정도: 싹이 비치고, 움찔 물러났다가, 맞는 걸음에 다 솟고, 조금 더 솟았다가 가라앉는다 */
export const sprout = (u: number, after: number) =>
  after > 0
    ? (after < 0.05 ? lerp(0.9, 1.08, after / 0.05) : lerp(1.08, 1, smoothstep(0.05, 0.13, after))) * (1 - smoothstep(0.24, 0.72, after))
    : u > 0.05
      ? 0.24 * smoothstep(0.6, 0.25, u) - 0.08 * smoothstep(0.2, 0.08, u)
      : lerp(0.9, 0.16, u / 0.05)
/** 던진 바위의 길. f 는 손을 떠난 뒤의 몫이다 (0 손, 1 땅). 옆으로는 먼저 다 가서, 끝에는 겨눈 자리로 곧게 떨어진다 */
export function thrown(from: Spot, to: Spot, f: number): Spot {
  const over = smoothstep(0, 0.75, f)
  return { x: lerp(from.x, to.x, over), z: lerp(from.z, to.z, over), y: lerp(from.y, to.y + SET, f) + 5.2 * f * (1 - f) }
}

/** 묶음에 하나를 놓는다: 앞뒤로 pitch 만큼 눕히고 세로축으로 yaw 만큼 돌린다 */
function put(b: Batch, x: number, y: number, z: number, yaw: number, pitch: number, sx: number, sy: number, sz: number, tint: Hue, rand: number) {
  const i = b.next()
  if (i < 0) return
  const m = b.mesh.instanceMatrix.array
  const [c, s, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)]
  const k = i * 16
  m[k] = c * sx
  m[k + 1] = 0
  m[k + 2] = -s * sx
  m[k + 3] = 0
  m[k + 4] = s * sp * sy
  m[k + 5] = cp * sy
  m[k + 6] = c * sp * sy
  m[k + 7] = 0
  m[k + 8] = s * cp * sz
  m[k + 9] = -sp * sz
  m[k + 10] = c * cp * sz
  m[k + 11] = 0
  m[k + 12] = x
  m[k + 13] = y
  m[k + 14] = z
  m[k + 15] = 1
  b.tint.array.set([tint[0], tint[1], tint[2], rand], i * 4)
}

/** 모델이 오기 전에 자리를 맡아 두는 빈 것 */
const BLANK: Baked = { pos: new Float32Array(9), nor: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), col: new Float32Array(9), dat: new Float32Array(12), mat: new Float32Array(12), idx: new Uint32Array([0, 1, 2]) }
const PLAIN: Hue = [1, 1, 1]

export class Roots {
  readonly patches: Patch[] = []
  /** 방금 땅이 터진 자리와 퍼진 넓이. 먼지는 sage.ts 가 낸다 */
  hits: { x: number; y: number; z: number; r: number }[] = []
  private readonly thorn: Batch
  private readonly slab: Batch
  /** 떠서 날아오는 바위는 적처럼 검은 테를 두른다. 박혀 갈라진 조각은 이제 해치지 않으니 두르지 않는다 */
  private readonly rock: Batch
  private readonly chunk: Batch
  /** 금과 구멍의 어둠: 예고의 속을 채운 빛 바로 위에 놓는다. 그 밑에 깔면 반 넘게 가려진다 */
  private readonly over = new Marks(true, 384, 4.05, 0.7)
  private laid = 0

  constructor(painter: Painter, private readonly land: Pick<Land, 'at' | 'height'>) {
    this.thorn = painter.batch(BLANK, 'still', 80, false)
    this.slab = painter.batch(BLANK, 'still', 128, false)
    this.rock = painter.batch(BLANK, 'foe', 12, false)
    this.chunk = painter.batch(BLANK, 'still', 27, false)
    painter.add(this.over.mesh)
    // 모델이 오기 전에는 그리지 않는다 (sage.ts)
    for (const b of [this.thorn, this.slab, this.rock, this.chunk, this.over]) b.send()
  }
  /** 떠서 날아오는 바위에 주인공이 비치는 재질을 입힌다 (sage.ts) */
  dress(veil: Material) {
    this.rock.mesh.material = veil
  }
  join(models: GroundModels) {
    for (const [b, model] of [[this.thorn, models.thorn], [this.slab, models.slab], [this.rock, models.rock], [this.chunk, models.rock]] as const) {
      const g = Painter.geometry(model)
      for (const k of ['tint', 'sway', 'act'] as const) if (b[k]) g.setAttribute(k, b[k])
      b.mesh.geometry = g
    }
  }

  /** 규칙이 dt 초 나아간 뒤. 새 기술의 땅을 깔고, 예고가 끝난 자리를 터뜨린다. by 는 그려진 현자다 */
  update(run: Run, casts: readonly Cast[], dt: number, by: Stand) {
    for (const c of casts) for (const [nth, tele] of c.teles.entries()) this.patches.push(this.lay(c, tele, nth, by))
    if (dt <= 0) return
    for (const p of this.patches) {
      if (run.teles.includes(p.tele)) {
        // 기술을 쓰다 말고 손을 내리쳐도 뜬 바위는 제 예고를 기다려 떠난다
        if (p.skill === 'rocks' && p.tele.t > LOFT) p.held = this.lifted(p, by)
        continue
      }
      if (p.tele.t > 0) {
        p.gone += dt
        continue
      }
      if (!p.after) this.hits.push({ x: p.x, y: p.y, z: p.z, r: p.r })
      p.after += dt
    }
    for (let i = this.patches.length; i--; ) {
      const p = this.patches[i]!
      if (p.after > LAST[p.skill] || p.gone > TAKEN) this.patches.splice(i, 1)
    }
  }

  // ===== 땅을 까는 법 =====
  private lay({ skill, teles }: Cast, tele: Telegraph, nth: number, by: Stand): Patch {
    const R = rng(97 + this.laid++ * 13)
    const { x, z } = this.land.at(tele.x, tele.y)
    const p: Patch = { skill, tele, nth, x, z, y: this.land.height(x, z), r: tele.r * METER, after: 0, gone: 0, slabs: [], thorns: [], cracks: [], torn: { x, y: 0, z }, held: { x, y: 0, z } }
    const toward = (t: Telegraph) => {
      const at = this.land.at(t.x, t.y)
      return Math.atan2(at.z - z, at.x - x)
    }
    if (skill === 'trap') {
      // 가운데에서 네 갈래로 셋씩 뻗는다 (run.ts): 금은 갈래를 따라 이어지고, 사이마다 짧은 것이 하나씩 난다
      const way = nth ? toward(teles[0]!) : 0
      const ways = nth ? [way, way + Math.PI, way + 1.25, way - 1.35] : [1, 4, 7, 10].map((i) => toward(teles[i]!))
      for (const [i, a] of ways.entries()) this.crack(p, a, 0.1, i < 2 || !nth ? EDGE : 0.62, i < 2 || !nth ? 0.075 : 0.05, R)
      this.ring(p, nth ? 5 : 6, EDGE, 0.5, 1, R)
      const n = nth ? 4 : 5
      for (let i = 0; i <= n; i++) {
        const [a, out] = i ? [(i / n) * TURN + R() * 0.7, 0.3 * p.r] : [R() * TURN, 0.03]
        const [tx, tz] = [x + Math.sin(a) * out, z + Math.cos(a) * out]
        p.thorns.push({ x: tx, z: tz, y: this.land.height(tx, tz), yaw: a + (R() - 0.5) * 0.8, lean: i ? 0.12 + R() * 0.22 : -0.1, tall: i ? 0.62 + R() * 0.24 : 0.95 })
      }
    } else if (skill === 'rocks') {
      const [tx, tz] = beside(by, LIFT[nth % 3]!.side * 1.75, 1.3 - 0.9 * (nth >> 1))
      p.torn = { x: tx, z: tz, y: this.land.height(tx, tz) }
      p.held = { ...p.torn, y: p.torn.y - ROCK }
      for (let i = 0; i < 8; i++) this.crack(p, ((i + R() * 0.6) / 8) * TURN, 0.3, EDGE - 0.15 * R(), 0.075, R, 1)
    } else if (skill === 'stomp') {
      this.ring(p, 10, 0.54, 0.8, 0.8, R)
      this.ring(p, 17, EDGE, 0.85, 1, R)
      for (let i = 0; i < 7; i++) this.crack(p, ((i + R() * 0.5) / 7) * TURN, 0.3, EDGE, 0.11, R, 4)
    } else {
      this.ring(p, 8, EDGE, 0.62, 1, R)
      this.ring(p, 5, 0.46, 0.42, 0.42, R)
    }
    return p
  }
  /** 흙판을 둘러놓는다. 바깥 모서리의 두 끝이 반지름의 out 에 닿고 안으로 long 미터쯤 뻗는다 */
  private ring(p: Patch, n: number, out: number, long: number, k: number, R: () => number) {
    const start = R() * TURN
    for (let i = 0; i < n; i++) {
      const yaw = start + ((i + (R() - 0.5) * 0.3) / n) * TURN
      const w = ((TURN * out * p.r) / n) * (0.68 + R() * 0.18)
      const r = Math.sqrt((out * p.r) ** 2 - (w * 0.56) ** 2)
      const [x, z] = [p.x + Math.sin(yaw) * r, p.z + Math.cos(yaw) * r]
      p.slabs.push({ x, z, y: this.land.height(x, z), yaw, w, l: long * (0.85 + R() * 0.3), k: k * (0.75 + R() * 0.5) })
    }
  }
  /** 가운데에서 a 쪽으로 뻗는 금: 토막마다 조금씩 꺾이고, 앞 토막의 끝이 꺾인 데를 지나쳐 곁가지로 남는다 */
  private crack(p: Patch, a: number, start: number, end: number, w: number, R: () => number, n = 2) {
    let r = start * p.r
    let [x, z] = [p.x + Math.cos(a) * r, p.z + Math.sin(a) * r]
    const step = ((end - start) * p.r) / n
    const side = R() < 0.5 ? 1 : -1
    for (let i = 0; i < n; i++) {
      r += step
      // 가운데에서 본 각을 좌우로 번갈아 틀어 꺾되, 마지막 끝은 제 갈래 위로 돌아온다
      const at = i === n - 1 ? a : a + (side * (i % 2 ? -1 : 1) * (0.16 + R() * 0.2) * step) / r
      const [tx, tz] = [p.x + Math.cos(at) * r, p.z + Math.sin(at) * r]
      const more = i === n - 1 ? 1 : 1.35
      const [dx, dz] = [(tx - x) * more, (tz - z) * more]
      const [mx, mz] = [x + dx / 2, z + dz / 2]
      p.cracks.push({ x: mx, z: mz, y: this.land.height(mx, mz), turn: Math.atan2(dz, dx), half: Math.hypot(dx, dz) / 2, w: w * (1 - (0.45 * i) / n), from: i / n, to: (i + 1) / n })
      ;[x, z] = [tx, tz]
    }
  }

  // ===== 그리기 =====
  /** trial 이 rock 이나 ground 면 그것을 보이지 않게 한 점으로 줄여 그린다: 처음 쓰는 장에서 멎지 않게 미리 그래픽 카드에 올린다 (sage.ts) */
  draw(to: Lights, trial?: Trial) {
    const all = [this.thorn, this.slab, this.rock, this.chunk]
    for (const b of all) b.count = 0
    const tried = trial === 'rock' ? [this.rock] : trial === 'ground' ? [this.thorn, this.slab, this.chunk] : []
    for (const b of tried) put(b, 0, 0, 0, 0, 0, 0, 0, 0, PLAIN, 0)
    for (const p of this.patches) this[p.skill](p, to)
    for (const b of all) b.send()
    this.over.send()
  }

  /** 뿌리 덫 한 자리: 금이 벌어지고, 흙판이 꽃잎처럼 젖혀지고, 그 속에서 뿌리가 솟는다 */
  private trap(p: Patch, to: Lights) {
    const u = Math.max(0, p.tele.t)
    const { after: a } = p
    const left = 1 - clamp(p.gone / TAKEN)
    // 땅이 열린 정도. 먼 자리일수록 규칙의 예고가 길어 저절로 가운데부터 차례로 열린다
    const open = smoothstep(0.75, 0.45, u) * left
    const settle = smoothstep(0.3, LAST.trap, a)
    const flash = a ? Math.exp(-a / 0.07) : 0
    const hot = a ? smoothstep(0.24, 0.02, a) : heat(u)
    const wide = open * (1 - settle)
    this.hole(p, 0.5 * p.r * (0.6 + 0.4 * open), 0.85 * wide)
    this.glow(p, 0.85 * p.r, (0.55 * hot + 1.4 * flash) * open)
    this.lines(p, open, TEAL, 0.12 + 0.95 * hot + 1.6 * flash, 1 - settle)
    const lift = a ? 1 + 0.35 * flash : lerp(0.18, 0.8, smoothstep(0.5, 0.05, u))
    this.slabs(p, 0.85 * lift * wide, open * (1 - smoothstep(0.5, LAST.trap, a)))
    const up = sprout(u, a) * open
    // 솟는 순간 청록으로 달아올랐다가 식고, 가라앉을 때는 어둡다: 다 끝난 자리가 아직 위험해 보이지 않게
    const [cool, dark] = [a ? smoothstep(0.04, 0.2, a) : 1, smoothstep(0.16, 0.36, a)]
    const tint = [1, 4.6, 6.2].map((hot, i) => lerp(hot, lerp(1.7 - 0.1 * i, 0.7, dark), cool)) as [number, number, number]
    if (up > 0.02) for (const [i, t] of p.thorns.entries()) put(this.thorn, t.x, t.y - (1 - up) * t.tall * 1.05, t.z, t.yaw, t.lean, t.tall, t.tall, t.tall, tint, i * 0.37)
    // 솟는 순간 튀는 빛의 알갱이
    if (a && a < 0.5) for (let i = 0; i < 3; i++) {
      const w = i * 2.1 + p.nth
      const s = 0.11
      to.air.add({ x: p.x + Math.sin(w) * (0.25 + a) * p.r * 0.7, y: p.y + 0.3 + (2.4 + i * 0.5) * a - 2.6 * a * a, z: p.z + Math.cos(w) * 0.4 * p.r, w: s, h: s, shape: [SHAPE.orb, s, 0, 0], hue: TEAL, alpha: 1 - a / 0.5, near: 0.6 })
    }
  }

  /** 바위 하나: 땅에서 뜯겨 손 위에 떴다가, 던져져 겨눈 자리에 박히고, 셋으로 갈라져 꺼진다 */
  private rocks(p: Patch) {
    const u = Math.max(0, p.tele.t)
    const { after: a, held } = p
    const past = p.tele.total - u
    const left = 1 - clamp(p.gone / TAKEN)
    const f = clamp(1 - u / LOFT)
    // 뜯겨 나온 자리는 잠깐 파여 있다
    const { from, to: up } = LIFT[p.nth % 3]!
    this.hole(p.torn, 0.75 * smoothstep(from, up, past), 0.7 * smoothstep(from, up, past) * smoothstep(1.1, 0.5, past - up) * left)
    // 떨어질 자리의 그늘은 바위가 다가올수록 넓고 짙다
    if (!a) this.hole(p, lerp(0.35, 0.8, f) * p.r, lerp(0.3, 0.85, f) * left)
    else {
      const flash = Math.exp(-a / 0.08)
      const fade = 1 - smoothstep(0.55, LAST.rocks, a)
      this.hole(p, 0.75 * p.r, 0.8 * fade)
      this.lines(p, 1, EARTH, 0.22 + 0.9 * flash, fade)
    }
    if (past <= from || left <= 0) return
    const size = ROCK * left
    const [yaw, pitch] = [p.nth * 1.9 + Math.min(past, p.tele.total - LOFT) * 0.7 + 2.3 * f, 1.9 * f]
    if (a < 0.08) {
      const at = f > 0 ? thrown(held, p, f) : held
      put(this.rock, at.x, at.y - 1.5 * (1 - left), at.z, yaw, pitch, size, size, size, PLAIN, p.nth)
      return
    }
    const split = smoothstep(0.08, 0.22, a)
    for (let i = 0; i < 3; i++) {
      const w = yaw + i * 2.1
      const [out, s] = [size * lerp(0.24, 0.52, split), size * (0.58 + 0.07 * i)]
      put(this.chunk, p.x + Math.sin(w) * out, p.y + lerp(SET, 0.12, split) - 1.05 * smoothstep(0.55, 1.2, a), p.z + Math.cos(w) * out, w, pitch + 0.5 * split * (i - 1), s, s, s, PLAIN, p.nth + i * 0.3)
    }
  }

  /** 땅 구르기: 금이 테까지 달리며 땅이 덜컹이고, 두 손이 닿는 걸음에 둘레가 통째로 튀어 오른다 */
  private stomp(p: Patch) {
    const u = Math.max(0, p.tele.t)
    const { after: a } = p
    const left = 1 - clamp(p.gone / TAKEN)
    const fill = 1 - u / p.tele.total
    // 튄 뒤의 청록은 바로 꺼진다: 사방으로 튀는 불이 그 자리를 이어받는다
    const flash = a ? Math.exp(-a / 0.045) : 0
    const hot = a ? smoothstep(0.12, 0, a) : heat(u)
    const sink = smoothstep(0.45, LAST.stomp, a)
    this.lines(p, fill, TEAL, 0.12 + 0.95 * hot + 1.4 * flash, left * (1 - sink))
    const hop = Math.sin(Math.PI * clamp(a / 0.36))
    const shake = (i: number) => (a ? 0.14 + 0.75 * hop : (0.1 + 0.07 * Math.sin(u * 62 + i * 2.4)) * fill)
    this.slabs(p, shake, left * smoothstep(0, 0.25, fill) * (1 - sink), 0.5 * hop)
    this.wave(p, 0.3, 0.24)
  }

  /** 내리찍기: 손이 떨어지는 그늘이 지고, 닿는 걸음에 둘레의 땅이 들렸다가 꺼진다 */
  private slam(p: Patch) {
    const u = Math.max(0, p.tele.t)
    const { after: a } = p
    const left = 1 - clamp(p.gone / TAKEN)
    if (!a) {
      const fall = smoothstep(0.34, 0, u)
      if (fall) this.hole(p, lerp(0.3, 0.8, fall) * p.r, 0.7 * fall * left)
      return
    }
    const sink = smoothstep(0.32, LAST.slam, a)
    this.hole(p, 0.72 * p.r, 0.85 * (1 - sink))
    this.slabs(p, 0.8 * (1 + 0.4 * Math.exp(-a / 0.05)) * smoothstep(0, 0.04, a) * (1 - 0.8 * sink), 1 - sink)
    this.wave(p, 0.4, 0.16)
  }

  /** 땅에 뚫린 어둠 */
  private hole(at: Spot, r: number, alpha: number) {
    if (alpha > 0.01) this.over.add({ x: at.x, y: at.y + 0.04, z: at.z, w: r, h: r, shape: [SHAPE.shade, 0, 0, 0], hue: DARK, alpha, near: 0.05 })
  }
  private glow(p: Patch, r: number, k: number) {
    if (k > 0.01) this.over.add({ x: p.x, y: p.y + 0.05, z: p.z, w: r, h: r, shape: [SHAPE.glow, 1.5, r, 0], hue: TEAL, alpha: k, near: 0.06 })
  }
  /** 친 순간, 손이 닿은 데서 테까지 달려가 꺼지는 물결. 어디까지 쳤는지를 보인다 */
  private wave(p: Patch, from: number, time: number) {
    const f = p.after / time
    if (f <= 0 || f >= 1) return
    const r = p.r * lerp(from, 0.93, 1 - (1 - f) ** 2)
    const w = Math.min(p.r, r + 0.35)
    const k = 1.7 * (1 - f)
    this.over.add({ x: p.x, y: p.y + 0.05, z: p.z, w, h: w, shape: [SHAPE.ring, r, lerp(0.22, 0.07, f), 0], hue: [TEAL[0] * k, TEAL[1] * k, TEAL[2] * k], alpha: 1, near: 0.35 })
  }
  /** 금을 자란 만큼 긋는다 */
  private lines(p: Patch, grown: number, hue: Hue, k: number, alpha: number) {
    if (alpha < 0.01) return
    const bright: Hue = [hue[0] * k, hue[1] * k, hue[2] * k]
    for (const c of p.cracks) {
      const g = clamp((grown - c.from) / (c.to - c.from))
      if (g <= 0) continue
      const half = c.half * g
      const back = c.half - half
      this.over.add({ x: c.x - Math.cos(c.turn) * back, y: c.y + 0.05, z: c.z - Math.sin(c.turn) * back, turn: c.turn, w: half, h: c.w * 1.8, shape: [SHAPE.streak, half, c.w, 1], hue: bright, alpha, near: 0.08 })
    }
  }
  /** 흙판을 angle 만큼 젖히고 hop 만큼 띄운다. shown 이 0이면 땅속에 묻혀 있다 */
  private slabs(p: Patch, angle: number | ((i: number) => number), shown: number, hop = 0) {
    if (shown > 0.01) for (const [i, s] of p.slabs.entries()) put(this.slab, s.x, s.y - 0.13 * (1 - shown) + hop * s.k, s.z, s.yaw, (typeof angle === 'number' ? angle : angle(i)) * s.k, s.w, s.l, s.l, PLAIN, i * 0.21)
  }

  /** 손을 떠나기 전의 바위: 땅에서 뜯겨 손 위까지 올라 떠 있는다 */
  private lifted(p: Patch, by: Stand): Spot {
    const { side, from, to } = LIFT[p.nth % 3]!
    const past = p.tele.total - p.tele.t
    const k = smoothstep(from, to, past)
    const [x, z] = beside(by, side * 2.05, 0.95)
    return { x: lerp(p.torn.x, x, k), z: lerp(p.torn.z, z, k), y: lerp(p.torn.y - ROCK * 0.7, by.y + 3.85 + 0.06 * Math.sin(past * 8 + p.nth), k) }
  }
}

/** 몸에서 본 자리 (오른쪽 x, 앞 z) 를 땅 위의 자리로 */
function beside(by: Stand, x: number, z: number): [number, number] {
  const [s, c] = [Math.sin(by.yaw), Math.cos(by.yaw)]
  return [by.x + x * c + z * s, by.z - x * s + z * c]
}
