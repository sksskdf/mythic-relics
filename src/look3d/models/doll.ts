import { euler, spin, type M3 } from '../rig'
import { Clay, GRAIN, join as joinAll, type Baked, type Color, type Paint, type Skin, type Solid, type TubeOpt, type V3 } from './clay'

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
  const l = Math.hypot(...v) || 1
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
/** clay.ts 의 join 과 같되, 멀어서 겉에 닿지 않는 덩어리는 재지 않는다: 켤 때 빚는 시간이 준다 */
export function join(k: number, ...list: Solid[]): Solid {
  const { box } = joinAll(k, ...list)
  return {
    box,
    d: (x, y, z) => {
      let m = 1e9
      for (const s of list) {
        const b = s.box
        const reach = m + k
        if (Math.max(b[0]! - x, x - b[3]!, b[1]! - y, y - b[4]!, b[2]! - z, z - b[5]!) > Math.max(0, reach)) continue
        const v = s.d(x, y, z)
        const h = Math.max(k - Math.abs(m - v), 0) / k
        m = Math.min(m, v) - h * h * k * 0.25
      }
      return m
    },
  }
}
/** 눕힌 고리 (y축 둘레) */
export const ring = (big: number, small: number): Solid => ({
  d: (x, y, z) => Math.hypot(Math.hypot(x, z) - big, y) - small,
  box: [-big - small, -small, -big - small, big + small, small, big + small],
})
/** 거리 함수를 바로 적는다 */
export const free = (d: Solid['d'], box: number[]): Solid => ({ d, box })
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

/** 붙인 것 하나: 점이 몇 개이고 무엇을 따르나 */
interface Run {
  n: number
  follow: Follow
  mark: number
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
    const run = { n: 0, follow, mark: this.mark }
    this.solids.push(run)
    this.clay.add(s, (...p) => (run.n++, paint(...p)), o)
  }
  /** 굽은 관 하나 */
  tube(pts: V3[], radius: (t: number) => number, o: TubeOpt, follow: Follow) {
    const run = { n: 0, follow, mark: this.mark }
    this.laid.push(run)
    this.clay.tube(pts, radius, { ...o, color: (t, a) => (run.n++, o.color(t, a)) })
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
    faceOut(p)
    this.others.push(p)
  }
  /** 따로 빚은 것을 돌리고 옮겨 붙인다. follow 가 없으면 제 뼈를 그대로 따른다 */
  attach(o: Part, at: V3, turn: V3 | M3, size: number, follow?: Follow) {
    const n = o.pos.length / 3
    const p: Part = { ...o, pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), crease: new Float32Array(n * 3), joint: new Uint8Array(o.joint), weight: new Float32Array(o.weight) }
    const go = moved(at, turn, size)
    const face = turner(turn)
    for (let i = 0; i < n; i++) {
      const c = go(o.pos[i * 3]!, o.pos[i * 3 + 1]!, o.pos[i * 3 + 2]!)
      p.pos.set(c, i * 3)
      for (const name of ['nor', 'crease'] as const) p[name].set(face(o[name][i * 3]!, o[name][i * 3 + 1]!, o[name][i * 3 + 2]!), i * 3)
      if (follow) bind(p, i, follow(...c))
    }
    this.others.push(p)
  }

  bake(): Rigged {
    const b = this.clay.bake()
    const p: Part = { ...b, crease: b.nor.slice(), joint: new Uint8Array((b.pos.length / 3) * 4), weight: new Float32Array((b.pos.length / 3) * 4) }
    let i = 0
    // 관은 바로, 덩어리는 다 모은 뒤에 쌓인다
    for (const { n, follow, mark } of [...this.laid, ...this.solids])
      for (const end = i + n; i < end; i++) {
        bind(p, i, follow(b.pos[i * 3]!, b.pos[i * 3 + 1]!, b.pos[i * 3 + 2]!))
        p.mat[i * 4 + 3] = mark
      }
    return joined([p, ...this.others])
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
function bind(p: Part, i: number, to: (readonly [number, number])[]) {
  const best = to.filter((a) => a[1] > 0.004).sort((a, b) => b[1] - a[1]).slice(0, 4)
  const sum = best.reduce((s, a) => s + a[1], 0) || 1
  for (let k = 0; k < 4; k++) {
    p.joint[i * 4 + k] = best[k]?.[0] ?? 0
    p.weight[i * 4 + k] = (best[k]?.[1] ?? 0) / sum
  }
}
/** 뒤집힌 삼각형을 겉으로 돌린다 */
function faceOut({ pos, nor, idx }: Part) {
  const at = (from: Float32Array, i: number): V3 => [from[i * 3]!, from[i * 3 + 1]!, from[i * 3 + 2]!]
  for (let k = 0; k < idx.length; k += 3) {
    const [a, b, c] = [idx[k]!, idx[k + 1]!, idx[k + 2]!]
    const face = cross(plus(at(pos, b), at(pos, a), -1), plus(at(pos, c), at(pos, a), -1))
    if (dot(face, at(nor, a)) + dot(face, at(nor, b)) + dot(face, at(nor, c)) >= 0) continue
    idx[k + 1] = c
    idx[k + 2] = b
  }
}
function joined(parts: Part[]): Rigged {
  const n = parts.reduce((s, p) => s + p.pos.length / 3, 0)
  const all = blank(n, new Uint32Array(parts.reduce((s, p) => s + p.idx.length, 0)))
  let v = 0
  let t = 0
  for (const p of parts) {
    for (const [name, size] of FIELDS) all[name].set(p[name], v * size)
    for (const i of p.idx) all.idx[t++] = v + i
    v += p.pos.length / 3
  }
  return all
}
/** 왼쪽 것을 오른쪽으로 비춘다 (x 를 뒤집는다) */
export function mirrored(o: Rigged): Rigged {
  const over = (a: Float32Array) => a.map((v, i) => (i % 3 ? v : -v))
  const p = { ...o, pos: over(o.pos), nor: over(o.nor), crease: over(o.crease), idx: o.idx.slice() }
  faceOut(p)
  return p
}

/**
 * 놀 때는 키가 화소 칠팔십이다. 작은 칸마다 방향과 재질과 뼈가 같은 점들을 하나로 모아 면을 덜어 낸다.
 * 재질이나 표나 뼈가 다른 점은 모으지 않으므로 옷과 살이 붙지 않는다.
 */
export function thin(o: Rigged, cell: number): Rigged {
  const n = o.pos.length / 3
  const group = new Map<string, number>()
  const to = new Uint32Array(n)
  const first: number[] = []
  const count: number[] = []
  for (let i = 0; i < n; i++) {
    const at = (k: number) => Math.round(o.pos[i * 3 + k]! / cell)
    const side = (from: Float32Array) => [0, 1, 2].map((k) => Math.round(from[i * 3 + k]! * 1.2))
    const key = `${at(0)},${at(1)},${at(2)},${side(o.nor)},${side(o.crease)},${o.mat[i * 4]},${o.mat[i * 4 + 3]},${o.joint[i * 4]}`
    let g = group.get(key)
    if (g === undefined) {
      group.set(key, (g = first.length))
      first.push(i)
      count.push(0)
    }
    to[i] = g
    count[g]!++
  }
  const out = blank(first.length, new Uint32Array(0))
  for (let i = 0; i < n; i++) {
    const g = to[i]!
    for (const [name, size] of [['pos', 3], ['nor', 3], ['crease', 3], ['col', 3], ['dat', 4]] as const) for (let k = 0; k < size; k++) out[name][g * size + k]! += o[name][i * size + k]! / count[g]!
  }
  // 결의 자리와 뼈는 섞으면 뜻이 없어진다: 첫 점의 것을 쓴다. 문양을 그릴 면의 자리만은 점과 함께 섞는다
  first.forEach((i, g) => {
    for (const name of ['mat', 'joint', 'weight'] as const) out[name].set(o[name].subarray(i * 4, i * 4 + 4), g * 4)
    out.nor.set(unit([out.nor[g * 3]!, out.nor[g * 3 + 1]!, out.nor[g * 3 + 2]!]), g * 3)
    if (o.mat[i * 4 + 3]! >= MARK.cover) out.mat.fill(0, g * 4 + 1, g * 4 + 3)
  })
  for (let i = 0; i < n; i++) if (o.mat[i * 4 + 3]! >= MARK.cover) for (const k of [1, 2]) out.mat[to[i]! * 4 + k]! += o.mat[i * 4 + k]! / count[to[i]!]!
  const idx: number[] = []
  const seen = new Set<number>()
  for (let t = 0; t < o.idx.length; t += 3) {
    const [a, b, c] = [to[o.idx[t]!]!, to[o.idx[t + 1]!]!, to[o.idx[t + 2]!]!]
    if (a === b || b === c || a === c) continue
    // 겹쳐진 면은 하나만 남긴다
    const [i, j, k] = [a, b, c].sort((m, n) => m - n) as [number, number, number]
    const key = (i * first.length + j) * first.length + k
    if (seen.has(key)) continue
    seen.add(key)
    idx.push(a, b, c)
  }
  return { ...out, idx: new Uint32Array(idx) }
}
