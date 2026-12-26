import { euler, spin, type M3 } from '../rig'
import { atLeast, blend, borrow, Clay, each, giveBack, GRAIN, highest, join as joinAll, lowest, outward, softMin, type Baked, type Color, type Paint, type Skin, type Solid, type Spots, type TubeOpt, type V3 } from './clay'

/** 뼈에 묶는 점토: clay.ts 로 빚으면서 점마다 따를 뼈와 그 몫을 함께 적는다. 화면을 모른다 (워커와 시험에서 돈다) */

/** 뼈에 묶인 모델: 점마다 따를 뼈 넷의 번호와 몫 (큰 것부터, 더하면 1) */
export interface Rigged extends Baked {
  joint: Uint8Array
  weight: Float32Array
  /** 짙은 테를 두를 때 점이 밀리는 쪽. 매끈한 데서는 면의 방향이고, 각진 모서리에서는 맞닿은 면들의 방향을 더한 것이라 테가 벌어지지 않는다 */
  crease: Float32Array
}
/** 이 자리의 점이 따를 뼈들과 그 몫 (모델 전체의 자리로 잰다) */
export type Follow = (x: number, y: number, z: number) => (readonly [bone: number, share: number])[]
export const only = (bone: number): Follow => () => [[bone, 1]]
/** 점에 적어 두는 표(mat 의 넷째 칸). 셰이더가 이것을 보고 덮은 책에만 있는 것(shut)을 감추고, 크게 펄럭이는 천(cloth)과 책의 겉가죽(hide · cover)이 빛을 받는 방향을 고치고, 겉장과 쪽에 켜진 것을 그린다 (hero.ts) */
export const MARK = { none: 0, shut: 1, cloth: 2, hide: 3, cover: 4, left: 5, right: 6, leaf: 7 } as const

// ===== 자리 셈 =====
export const plus = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
export const between = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
export const unit = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}
export const cross = (u: V3, v: V3): V3 => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const turner = (turn: V3 | M3) => {
  const m = turn.length === 9 ? turn : euler(turn)
  return (x: number, y: number, z: number) => spin(m, [x, y, z])
}
/** 돌리고(x → y → z 차례) 키우고 옮기는 셈 */
export const moved = (at: V3, turn: V3 | M3 = [0, 0, 0], size = 1) => {
  const f = turner(turn)
  return (x: number, y: number, z: number): V3 => plus(at, f(x, y, z), size)
}

// ===== clay.ts 에 없는 덩어리 =====
/** 점마다 out 에 v 를 부드럽게 잇고, 가장 먼 값을 돌려준다. 상자 b 가 멀어 겉에 닿지 않는 점은 그대로 둔다 */
function touch(out: Float64Array, v: Float64Array, { n, x, y, z }: Spots, b: number[], k: number) {
  const [ax, ay, az, bx, by, bz] = b as [number, number, number, number, number, number]
  let far = -1e9
  for (let i = 0; i < n; i++) {
    let m = out[i]!
    // k 넘게 먼 것은 이어도 달라지지 않는다
    if (v[i]! - m < k) {
      const px = x[i]!
      const py = y[i]!
      const pz = z[i]!
      const reach = m + k > 0 ? m + k : 0
      if (ax - px <= reach && px - bx <= reach && ay - py <= reach && py - by <= reach && az - pz <= reach && pz - bz <= reach) out[i] = m = softMin(m, v[i]!, k)
    }
    if (m > far) far = m
  }
  return far
}
/** clay.ts 의 join 과 같되, 점마다 상자가 멀어 겉에 닿지 않는 덩어리는 잇지 않는다: 켤 때 빚는 시간이 준다 */
export function join(k: number, ...list: Solid[]): Solid {
  const whole = joinAll(k, ...list)
  /** m 만큼 가까운 것을 이미 찾았을 때, 상자 b 에 든 덩어리가 상자 a 안의 점들에 닿을 수 있나 */
  const reaches = (m: number, b: number[], a: number[]) => Math.max(b[0]! - a[3]!, a[0]! - b[3]!, b[1]! - a[4]!, a[1]! - b[4]!, b[2]! - a[5]!, a[2]! - b[5]!) <= Math.max(0, m + k)
  /** 상자 a 안의 점이 모두 닿나 */
  const holds = (m: number, b: number[], a: number[]) => Math.max(b[0]! - a[0]!, a[3]! - b[3]!, b[1]! - a[1]!, a[4]! - b[4]!, b[2]! - a[2]!, a[5]! - b[5]!) <= Math.max(0, m + k)
  return {
    ...whole,
    d: (x, y, z) => list.reduce((m, s) => (reaches(m, s.box, [x, y, z, x, y, z]) ? softMin(m, s.d(x, y, z), k) : m), 1e9),
    all: (at, out) => {
      const v = borrow()
      each(list[0]!, at, out)
      let far = highest(out, at.n)
      for (let i = 1; i < list.length; i++) {
        const s = list[i]!
        if (!reaches(far, s.box, at.box) || atLeast(s, at.box) >= far + k) continue
        each(s, at, v)
        far = holds(lowest(out, at.n), s.box, at.box) ? blend(out, v, at.n, k) : touch(out, v, at, s.box, k)
      }
      giveBack(v)
    },
  }
}
/** 눕힌 고리 (y축 둘레) */
export const ring = (big: number, small: number): Solid => ({
  d: (x, y, z) => Math.hypot(Math.hypot(x, z) - big, y) - small,
  box: [-big - small, -small, -big - small, big + small, small, big + small],
  sure: [1, 0],
})
/** 거리 함수를 바로 적는다. all 과 sure 도 적으면 빨리 잰다 (clay.ts 의 Solid) */
export const free = (d: Solid['d'], box: number[], all?: Solid['all'], sure?: Solid['sure']): Solid => ({ d, box, ...(all && { all }), ...(sure && { sure }) })
/** s 까지의 거리가 h 보다 작을 수 있는 자리인가: 아닌 데서는 재지 않아도 된다 */
export function within({ box, sure }: Solid, h: number) {
  const [slow, less] = sure!
  const [ax, ay, az, bx, by, bz] = box.map((v, i) => v + ((h + less) / slow) * (i < 3 ? -1 : 1)) as [number, number, number, number, number, number]
  return (x: number, y: number, z: number) => x > ax && x < bx && y > ay && y < by && z > az && z < bz
}
/** 표면이 향하는 쪽 */
export const slope = (s: Solid, p: V3, e = 0.004): V3 =>
  unit([s.d(p[0] + e, p[1], p[2]) - s.d(p[0] - e, p[1], p[2]), s.d(p[0], p[1] + e, p[2]) - s.d(p[0], p[1] - e, p[2]), s.d(p[0], p[1], p[2] + e) - s.d(p[0], p[1], p[2] - e)])
/** 점을 표면에서 h 만큼 뜬 자리로 옮긴다 */
export function onto(s: Solid, p: V3, h: number): V3 {
  for (let i = 0; i < 6; i++) p = plus(p, slope(s, p), h - s.d(...p))
  return p
}

// ===== 판 =====
export interface SheetOpt extends Omit<Skin, 'uv' | 'cell' | 'shade'> {
  /** 결의 자리 (없으면 점의 x · y) */
  uv?: (u: number, v: number) => [number, number]
  color: (u: number, v: number) => Color
  /** 겉이 보는 쪽 (대강) */
  out: (u: number, v: number) => V3
  ao?: (u: number, v: number) => number
  /** 짙은 테가 부풀 쪽 (없으면 면의 방향). 각진 모서리에서 만나는 판들은 같은 자리에 같은 값을 낸다 */
  crease?: (p: V3) => V3
  /** u 의 끝이 처음과 이어진다 */
  loop?: boolean
}
type Part = Omit<Rigged, 'piece'>
const FIELDS = [['pos', 3], ['nor', 3], ['crease', 3], ['col', 3], ['dat', 4], ['mat', 4], ['joint', 4], ['weight', 4]] as const

/** 붙인 것 하나가 따르는 것과 적을 표. n 은 점의 수 */
interface Run {
  follow: Follow
  mark: number
  n?: number
}

export class Doll {
  private readonly clay: Clay
  private readonly laid: Run[] = []
  private readonly solids: Run[] = []
  private readonly others: Part[] = []
  /** 지금부터 붙이는 것에 적을 표 (MARK) */
  mark: number = MARK.none

  constructor(cell: number, grounded = false) {
    this.clay = new Clay(cell, grounded)
  }

  /** 덩어리 하나 */
  add(s: Solid, paint: Paint, o: Skin, follow: Follow) {
    this.solids.push({ follow, mark: this.mark })
    this.clay.add(s, paint, o)
  }
  /** 굽은 관 하나 */
  tube(pts: V3[], radius: (t: number) => number, o: TubeOpt, follow: Follow) {
    const first = this.clay.count
    this.clay.tube(pts, radius, o)
    this.laid.push({ follow, mark: this.mark, n: this.clay.count - first })
  }
  /** 얇은 판 하나: 가로 nu 칸, 세로 nv 칸. at 이 자리를 정한다 */
  sheet(nu: number, nv: number, at: (u: number, v: number) => V3, o: SheetOpt, follow: Follow) {
    const w = nu + 1
    const n = w * (nv + 1)
    const pts = Array.from({ length: n }, (_, i) => at((i % w) / nu, Math.floor(i / w) / nv))
    const p = blank(n, new Uint32Array(nu * nv * 6))
    const mid = (i: number) => (o.loop ? (i + nu) % nu : Math.max(0, Math.min(nu, i)))
    const row = (j: number) => Math.max(0, Math.min(nv, j)) * w
    pts.forEach((c, k) => {
      const i = k % w
      const j = Math.floor(k / w)
      const [u, v] = [i / nu, j / nv]
      const out = o.out(u, v)
      const n = cross(plus(pts[row(j) + mid(i + 1)]!, pts[row(j) + mid(i - 1)]!, -1), plus(pts[row(j + 1) + i]!, pts[row(j - 1) + i]!, -1))
      // 한 점으로 모인 자리에서는 방향을 잴 수 없다
      const side = Math.hypot(...n) < 1e-12 ? unit(out) : unit(dot(n, out) < 0 ? [-n[0], -n[1], -n[2]] : n)
      write(p, k, c, side, o.color(u, v), [o.ao?.(u, v) ?? 1, o.trans ?? 0, o.glow ?? 0, o.gloss ?? 0.05], [o.grain ?? GRAIN.plain, ...(o.uv?.(u, v) ?? ([c[0], c[1]] as const)), this.mark], follow)
      p.crease.set(o.crease?.(c) ?? side, k * 3)
      if (i < nu && j < nv) p.idx.set([k, k + 1, k + w + 1, k, k + w + 1, k + w], (j * nu + i) * 6)
    })
    outward(p.idx, 0, p.pos, p.nor)
    this.others.push(p)
  }
  /** 따로 빚은 것을 돌리고 옮겨 붙인다. follow 가 없으면 제 뼈를 그대로 따른다 */
  attach(o: Part, at: V3, turn: V3 | M3, size: number, follow?: Follow) {
    const m = turn.length === 9 ? turn : euler(turn)
    const p: Part = { ...o, pos: o.pos.slice(), nor: turned(o.nor, m), crease: turned(o.crease, m), joint: o.joint.slice(), weight: o.weight.slice() }
    carry(p, at, m, size, follow)
    this.others.push(p)
  }

  bake(): Rigged {
    const { pos, nor, col, dat, mat, idx } = this.clay.bake()
    const n = pos.length / 3
    const p: Part = { pos, nor, crease: nor.slice(), col, dat, mat, joint: new Uint8Array(n * 4), weight: new Float32Array(n * 4), idx }
    let from = 0
    // 관은 바로, 덩어리는 다 모은 뒤에 쌓인다
    for (const { follow, mark, n = 0 } of [...this.laid, ...this.solids.map((run, k) => ({ ...run, n: this.clay.sizes[k]! }))]) tie(p, from, (from += n), follow, mark)
    return this.others.length ? joined([p, ...this.others]) : p
  }
}

/** 점마다 따를 뼈와 표를 적는다 */
function tie(p: Part, from: number, to: number, follow: Follow, mark: number) {
  for (let i = from; i < to; i++) {
    bind(p, i, follow(p.pos[i * 3]!, p.pos[i * 3 + 1]!, p.pos[i * 3 + 2]!))
    p.mat[i * 4 + 3] = mark
  }
}
/** 방향들을 돌린다 */
function turned(a: Float32Array, m: M3) {
  const out = new Float32Array(a.length)
  for (let i = 0; i < a.length; i += 3) {
    const x = a[i]!
    const y = a[i + 1]!
    const z = a[i + 2]!
    out[i] = m[0] * x + m[1] * y + m[2] * z
    out[i + 1] = m[3] * x + m[4] * y + m[5] * z
    out[i + 2] = m[6] * x + m[7] * y + m[8] * z
  }
  return out
}
/** 점들을 돌리고 키우고 옮긴다. follow 가 있으면 옮긴 자리에서 따를 뼈를 다시 적는다 */
function carry(p: Part, at: V3, m: M3, size: number, follow?: Follow) {
  for (let i = 0; i < p.pos.length / 3; i++) {
    const x = p.pos[i * 3]!
    const y = p.pos[i * 3 + 1]!
    const z = p.pos[i * 3 + 2]!
    const a = at[0] + (m[0] * x + m[1] * y + m[2] * z) * size
    const b = at[1] + (m[3] * x + m[4] * y + m[5] * z) * size
    const c = at[2] + (m[6] * x + m[7] * y + m[8] * z) * size
    p.pos[i * 3] = a
    p.pos[i * 3 + 1] = b
    p.pos[i * 3 + 2] = c
    if (follow) bind(p, i, follow(a, b, c))
  }
}
const blank = (n: number, idx: Uint32Array): Part => ({
  pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), crease: new Float32Array(n * 3), col: new Float32Array(n * 3), dat: new Float32Array(n * 4), mat: new Float32Array(n * 4),
  joint: new Uint8Array(n * 4), weight: new Float32Array(n * 4), idx,
})
function write(p: Part, i: number, at: V3, side: V3, color: Color, dat: number[], mat: number[], follow: Follow) {
  p.pos.set(at, i * 3)
  p.nor.set(side, i * 3)
  p.col.set(color, i * 3)
  p.dat.set(dat, i * 4)
  p.mat.set(mat, i * 4)
  bind(p, i, follow(...at))
}
/** 몫이 큰 넷만 남겨 더해서 1이 되게 적는다 */
const best: [bones: number[], shares: number[]] = [[0, 0, 0, 0], [0, 0, 0, 0]]
function bind(p: Part, i: number, to: (readonly [number, number])[]) {
  const [bones, shares] = best
  let n = 0
  for (let q = 0; q < to.length; q++) {
    const share = to[q]![1]
    if (!(share > 0.004)) continue
    // 큰 것부터 놓는다. 같으면 먼저 온 것이 앞이다
    let k = n
    for (; k > 0 && shares[k - 1]! < share; k--) {
      if (k > 3) continue
      shares[k] = shares[k - 1]!
      bones[k] = bones[k - 1]!
    }
    if (k > 3) continue
    shares[k] = share
    bones[k] = to[q]![0]
    if (n < 4) n++
  }
  let sum = 0
  for (let k = 0; k < n; k++) sum += shares[k]!
  for (let k = 0; k < 4; k++) {
    p.joint[i * 4 + k] = k < n ? bones[k]! : 0
    p.weight[i * 4 + k] = k < n ? shares[k]! / sum : 0
  }
}
function joined(parts: Part[]): Rigged {
  const all = blank(parts.reduce((s, p) => s + p.pos.length / 3, 0), new Uint32Array(parts.reduce((s, p) => s + p.idx.length, 0)))
  let v = 0
  let t = 0
  for (const p of parts) {
    for (const [name, size] of FIELDS) all[name].set(p[name], v * size)
    shift(all.idx, t, p.idx, v)
    t += p.idx.length
    v += p.pos.length / 3
  }
  return all
}
/** idx 를 v 만큼 밀어 to 의 t 번째부터 적는다 */
function shift(to: Uint32Array, t: number, idx: Uint32Array, v: number) {
  for (let i = 0; i < idx.length; i++) to[t + i] = v + idx[i]!
}
/** 왼쪽 것을 오른쪽으로 비춘다 (x 를 뒤집는다) */
export function mirrored(o: Rigged): Rigged {
  const over = (a: Float32Array) => a.map((v, i) => (i % 3 ? v : -v))
  const p = { ...o, pos: over(o.pos), nor: over(o.nor), crease: over(o.crease), idx: o.idx.slice() }
  outward(p.idx, 0, p.pos, p.nor)
  return p
}

/** 네 수가 모두 같은 것끼리 한 번호로 묶는다 */
class Bins {
  /** 지금까지 나눈 묶음의 수 */
  n = 0
  private readonly table: Int32Array
  private readonly keys: Int32Array
  constructor(most: number) {
    this.table = new Int32Array(2 ** Math.ceil(Math.log2(most * 2 + 2))).fill(-1)
    this.keys = new Int32Array(most * 4)
  }
  /** 이 넷의 번호. 처음 보는 넷이면 새 번호 n 을 준다 */
  put(a: number, b: number, c: number, d: number) {
    const { table, keys } = this
    let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791) ^ Math.imul(d, 1640531527)
    h ^= h >>> 15
    for (; ; h++) {
      const g = table[h & (table.length - 1)]!
      if (g < 0) break
      const k = g * 4
      if (keys[k] === a && keys[k + 1] === b && keys[k + 2] === c && keys[k + 3] === d) return g
    }
    table[h & (table.length - 1)] = this.n
    const k = this.n * 4
    keys[k] = a
    keys[k + 1] = b
    keys[k + 2] = c
    keys[k + 3] = d
    return this.n++
  }
}
/** 점의 대강의 방향 둘과 재질 · 표 · 뼈를 한 수에 담는다: 이것이 다른 점은 모으지 않는다 */
function kind({ nor, crease, mat, joint }: Rigged, i: number) {
  let k = 0
  for (let q = i * 3; q < i * 3 + 3; q++) k = (k * 5 + Math.round(nor[q]! * 1.2) + 2) * 5 + Math.round(crease[q]! * 1.2) + 2
  return ((k * 8 + mat[i * 4]!) * 8 + mat[i * 4 + 3]!) * 64 + joint[i * 4]!
}
/**
 * 놀 때는 키가 화소 칠팔십이다. 작은 칸마다 방향과 재질과 뼈가 같은 점들을 하나로 모아 면을 덜어 낸다.
 * 재질이나 표나 뼈가 다른 점은 모으지 않으므로 옷과 살이 붙지 않는다.
 */
export function thin(o: Rigged, cell: number): Rigged {
  const n = o.pos.length / 3
  const bins = new Bins(n)
  /** 점마다 들어간 묶음, 묶음마다 첫 점과 든 점의 수 */
  const to = new Uint32Array(n)
  const first: number[] = []
  const count: number[] = []
  const at = (q: number) => Math.round(o.pos[q]! / cell)
  const gather = (i: number) => {
    const g = (to[i] = bins.put(at(i * 3), at(i * 3 + 1), at(i * 3 + 2), kind(o, i)))
    if (g === first.length) {
      first.push(i)
      count.push(0)
    }
    count[g]!++
  }
  for (let i = 0; i < n; i++) gather(i)
  const out = blank(first.length, new Uint32Array(o.idx.length))
  for (const [name, size] of [['pos', 3], ['nor', 3], ['crease', 3], ['col', 3], ['dat', 4]] as const) mingle(out[name], o[name], size, to, count)
  straighten(out.nor)
  // 결의 자리와 뼈는 섞으면 뜻이 없어진다: 첫 점의 것을 쓴다. 문양을 그릴 면의 자리만은 점과 함께 섞는다
  for (const name of ['mat', 'joint', 'weight'] as const) pick(out[name], o[name], first)
  const drawn = (i: number) => o.mat[i * 4 + 3]! >= MARK.cover
  first.forEach((i, g) => drawn(i) && out.mat.fill(0, g * 4 + 1, g * 4 + 3))
  to.forEach((g, i) => {
    if (drawn(i)) for (const k of [1, 2]) out.mat[g * 4 + k]! += o.mat[i * 4 + k]! / count[g]!
  })
  const faces = new Bins(o.idx.length / 3)
  const face = (a: number, b: number, c: number) => {
    if (a === b || b === c || a === c) return
    // 겹쳐진 면은 하나만 남긴다
    const low = Math.min(a, b, c)
    const high = Math.max(a, b, c)
    const was = faces.n
    if (faces.put(low, a + b + c - low - high, high, 0) < was) return
    out.idx[was * 3] = a
    out.idx[was * 3 + 1] = b
    out.idx[was * 3 + 2] = c
  }
  for (let t = 0; t < o.idx.length; t += 3) face(to[o.idx[t]!]!, to[o.idx[t + 1]!]!, to[o.idx[t + 2]!]!)
  return { ...out, idx: out.idx.slice(0, faces.n * 3) }
}
/** 점마다 수가 size 개씩인 값을, 같은 묶음에 든 점끼리 고르게 섞는다 */
function mingle(out: Float32Array, from: Float32Array, size: number, to: Uint32Array, count: number[]) {
  let i = 0
  let k = 0
  for (let q = 0; q < from.length; q++) {
    const g = to[i]!
    out[g * size + k]! += from[q]! / count[g]!
    if (++k < size) continue
    k = 0
    i++
  }
}
/** 점마다 수가 넷인 값에서 고른 점들의 것을 옮긴다 */
function pick(out: Float32Array | Uint8Array, from: Float32Array | Uint8Array, list: number[]) {
  for (let q = 0; q < out.length; q++) out[q] = from[list[q >> 2]! * 4 + (q & 3)]!
}
/** 방향마다 길이를 1로 한다 */
function straighten(nor: Float32Array) {
  for (let q = 0; q < nor.length; q += 3) {
    const l = Math.hypot(nor[q]!, nor[q + 1]!, nor[q + 2]!) || 1
    nor[q]! /= l
    nor[q + 1]! /= l
    nor[q + 2]! /= l
  }
}
