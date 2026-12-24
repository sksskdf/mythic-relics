import type { Run, Telegraph } from '../game/run'
import { Painter, type Batch } from './draw'
import { METER, type Land } from './land'
import { Marks, SHAPE, TEAL, type Hue, type Lights } from './marks'
import { clamp, lerp, rng, smoothstep, type Baked } from './models/clay'
import type { GroundModels } from './models/sage'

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
}

const TURN = Math.PI * 2
/** 금과 흙판이 닿는 데 (예고의 반지름에 대한 몫). 테는 덮지 않는다 */
const EDGE = 0.9
/** 터진 자리가 다 가라앉기까지, 거둬진 자리가 사라지기까지 (초) */
const LAST = { trap: 0.95, rocks: 1.4, stomp: 1.1, slam: 0.9 } as const
const TAKEN = 0.3

/** 금이 달아오른 정도 (예고에 남은 초): 어둡게 갈라져 있다가 끝에 하얗게 단다 */
export const heat = (u: number) => (u > 0.6 ? 0.06 : u > 0.2 ? 0.06 * (0.5 / 0.06) ** ((0.6 - u) / 0.4) : lerp(1, 0.5, clamp(u / 0.2)))
/** 뿌리가 솟은 정도: 싹이 비치고, 움찔 물러났다가, 맞는 걸음에 다 솟고, 조금 더 솟았다가 가라앉는다 */
export const sprout = (u: number, after: number) =>
  after > 0
    ? (after < 0.05 ? lerp(0.9, 1.08, after / 0.05) : lerp(1.08, 1, smoothstep(0.05, 0.13, after))) * (1 - smoothstep(0.24, 0.72, after))
    : u > 0.05
      ? 0.24 * smoothstep(0.6, 0.25, u) - 0.08 * smoothstep(0.2, 0.08, u)
      : lerp(0.9, 0.16, u / 0.05)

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

export class Roots {
  readonly patches: Patch[] = []
  /** 방금 땅이 터진 자리와 세기. 먼지는 sage.ts 가 낸다 */
  hits: { x: number; y: number; z: number; k: number }[] = []
  private readonly thorn: Batch
  private readonly slab: Batch
  private readonly rock: Batch
  /** 금과 구멍의 어둠: 예고의 속을 채운 빛 바로 위에 놓는다. 그 밑에 깔면 반 넘게 가려진다 */
  private readonly over = new Marks(true, 384, 4.05, 0.7)
  private laid = 0

  constructor(painter: Painter, private readonly land: Pick<Land, 'at' | 'height'>) {
    this.thorn = painter.batch(BLANK, 'still', 80, false)
    this.slab = painter.batch(BLANK, 'still', 128, false)
    this.rock = painter.batch(BLANK, 'still', 18, false)
    painter.add(this.over.mesh)
  }
  join(models: GroundModels) {
    for (const k of ['thorn', 'slab', 'rock'] as const) {
      const g = Painter.geometry(models[k])
      g.setAttribute('tint', this[k].tint)
      this[k].mesh.geometry = g
    }
  }

  /** 규칙이 dt 초 나아간 뒤. 새 기술의 땅을 깔고, 예고가 끝난 자리를 터뜨린다 */
  update(run: Run, casts: readonly Cast[], dt: number) {
    for (const c of casts) for (const [nth, tele] of c.teles.entries()) this.patches.push(this.lay(c, tele, nth))
    for (const p of this.patches) {
      if (run.teles.includes(p.tele)) continue
      if (p.tele.t > 0) {
        p.gone += dt
        continue
      }
      if (!p.after) this.hits.push({ x: p.x, y: p.y, z: p.z, k: p.r / 2.4 })
      p.after += dt
    }
    for (let i = this.patches.length; i--; ) {
      const p = this.patches[i]!
      if (p.after > LAST[p.skill] || p.gone > TAKEN) this.patches.splice(i, 1)
    }
  }

  // ===== 땅을 까는 법 =====
  private lay({ skill, teles }: Cast, tele: Telegraph, nth: number): Patch {
    const R = rng(97 + this.laid++ * 13)
    const { x, z } = this.land.at(tele.x, tele.y)
    const p: Patch = { skill, tele, nth, x, z, y: this.land.height(x, z), r: tele.r * METER, after: 0, gone: 0, slabs: [], thorns: [], cracks: [] }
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
    }
    return p
  }
  /** 흙판을 둘러놓는다. 바깥 모서리가 반지름의 out 에 닿고 안으로 long 미터쯤 뻗는다 */
  private ring(p: Patch, n: number, out: number, long: number, k: number, R: () => number) {
    const start = R() * TURN
    const r = out * p.r
    for (let i = 0; i < n; i++) {
      const yaw = start + ((i + (R() - 0.5) * 0.3) / n) * TURN
      const [x, z] = [p.x + Math.sin(yaw) * r, p.z + Math.cos(yaw) * r]
      p.slabs.push({ x, z, y: this.land.height(x, z), yaw: yaw + (R() - 0.5) * 0.35, w: ((TURN * r) / n) * (0.7 + R() * 0.2), l: long * (0.85 + R() * 0.35), k: k * (0.75 + R() * 0.5) })
    }
  }
  /** 가운데에서 a 쪽으로 뻗는 금: 토막마다 조금씩 꺾이고, 앞 토막의 끝이 꺾인 데를 지나쳐 곁가지로 남는다 */
  private crack(p: Patch, a: number, start: number, end: number, w: number, R: () => number, n = 2) {
    let [r, at] = [start * p.r, a]
    let [x, z] = [p.x + Math.cos(a) * r, p.z + Math.sin(a) * r]
    const step = ((end - start) * p.r) / n
    const side = R() < 0.5 ? 1 : -1
    for (let i = 0; i < n; i++) {
      const turn = at + side * (i % 2 ? -1 : 1) * (0.16 + R() * 0.22)
      r += step
      at = a
      const [tx, tz] = i === n - 1 ? [p.x + Math.cos(a) * r, p.z + Math.sin(a) * r] : [x + Math.cos(turn) * step, z + Math.sin(turn) * step]
      const more = i === n - 1 ? 1 : 1.5
      const [dx, dz] = [(tx - x) * more, (tz - z) * more]
      const [mx, mz] = [x + dx / 2, z + dz / 2]
      p.cracks.push({ x: mx, z: mz, y: this.land.height(mx, mz), turn: Math.atan2(dz, dx), half: Math.hypot(dx, dz) / 2, w: w * (1 - (0.45 * i) / n), from: i / n, to: (i + 1) / n })
      ;[x, z] = [tx, tz]
    }
  }

  // ===== 그리기 =====
  /** prime 은 보이지 않게 한 점으로 줄여 그린다: 처음 쓰는 장에서 멎지 않게 점들을 미리 그래픽 카드에 올린다 */
  draw(to: Lights, prime = false) {
    const all = [this.thorn, this.slab, this.rock]
    for (const b of all) b.count = 0
    if (prime) for (const b of all) put(b, 0, 0, 0, 0, 0, 0, 0, 0, [1, 1, 1], 0)
    for (const p of this.patches) if (p.skill === 'trap') this.trap(p, to)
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
    this.glow(p, 0.85 * p.r, TEAL, (0.55 * hot + 1.4 * flash) * open)
    this.lines(p, open, TEAL, 0.12 + 0.95 * hot + 1.6 * flash, 1 - settle)
    const lift = a ? 1 + 0.35 * flash : lerp(0.18, 0.8, smoothstep(0.5, 0.05, u))
    this.slabs(p, 0.85 * lift * wide, open * (1 - smoothstep(0.5, LAST.trap, a)))
    const up = sprout(u, a) * open
    const dark = smoothstep(0.1, 0.3, a)
    const tint: Hue = a && a < 0.05 ? [1, 5, 7] : [lerp(1.7, 0.7, dark), lerp(1.6, 0.7, dark), lerp(1.5, 0.75, dark)]
    for (const [i, t] of p.thorns.entries()) if (up > 0.02) put(this.thorn, t.x, t.y - (1 - up) * t.tall * 1.05, t.z, t.yaw, t.lean, t.tall, t.tall, t.tall, tint, i * 0.37)
    // 솟는 순간 튀는 빛의 알갱이
    if (a && a < 0.5) for (let i = 0; i < 3; i++) {
      const w = i * 2.1 + p.nth
      const s = 0.055
      to.air.add({ x: p.x + Math.sin(w) * (0.25 + a) * p.r * 0.7, y: p.y + 0.3 + (2.4 + i * 0.5) * a - 2.6 * a * a, z: p.z + Math.cos(w) * 0.4 * p.r, w: s * 2, h: s * 2, shape: [SHAPE.orb, s * 2, 0, 0], hue: TEAL, alpha: 1 - a / 0.5, near: 0.6 })
    }
  }

  /** 땅에 뚫린 어둠 */
  private hole(p: Patch, r: number, alpha: number) {
    if (alpha > 0.01) this.over.add({ x: p.x, y: p.y + 0.04, z: p.z, w: r, h: r, shape: [SHAPE.shade, 0, 0, 0], hue: TEAL, alpha, near: 0.05 })
  }
  private glow(p: Patch, r: number, hue: Hue, k: number) {
    if (k > 0.01) this.over.add({ x: p.x, y: p.y + 0.05, z: p.z, w: r, h: r, shape: [SHAPE.glow, 1.5, r, 0], hue, alpha: k, near: 0.06 })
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
  /** 흙판을 angle 만큼 젖힌다. shown 이 0이면 땅속에 묻혀 있다 */
  private slabs(p: Patch, angle: number, shown: number) {
    if (shown > 0.01) for (const [i, s] of p.slabs.entries()) put(this.slab, s.x, s.y - 0.13 * (1 - shown), s.z, s.yaw, angle * s.k, s.w, s.l, s.l, [1, 1, 1], i * 0.21)
  }
}
