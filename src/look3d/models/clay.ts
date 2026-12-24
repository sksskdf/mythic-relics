/**
 * 점토 빚기: 거리 함수로 덩어리를 만들어 부드럽게 이어 붙이고, 매끈한 면으로 뽑는다. 다발과 가지는 굽은 관으로 바로 만든다.
 * 화면을 모른다: 켤 때 워커(bake.ts)에서 돈다.
 */

export type V3 = [number, number, number]
/** 표면까지의 거리(안쪽은 음수)와 그 덩어리를 감싸는 상자 [작은 x y z, 큰 x y z] */
export interface Solid {
  d: (x: number, y: number, z: number) => number
  box: number[]
}
export type Color = number[]
/** 자리와 면의 방향에 따라 다른 색 */
export type Paint = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => Color

/** 표면의 결 (draw.ts 의 조각 셰이더와 같은 번호) */
export const GRAIN = { plain: 0, straw: 1, wood: 2, bark: 3, moss: 4, cloth: 5 } as const

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x))
export const mix = (a: Color, b: Color, t: number): Color => a.map((v, i) => lerp(v, b[i]!, clamp(t)))
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
/** 화면의 색(0xrrggbb)을 빛 계산에 쓰는 값으로 */
export const rgb = (hex: number): Color =>
  [16, 8, 0].map((s) => {
    const v = ((hex >> s) & 255) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })

// ===== 난수와 잡음 =====
export const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const hash = (x: number, y: number, z: number, s: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s + 11, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}
/** 이어지는 잡음 (0~1) */
export function noise(x: number, y: number, z: number, seed = 0) {
  const X = Math.floor(x)
  const Y = Math.floor(y)
  const Z = Math.floor(z)
  const ease = (t: number) => t * t * (3 - 2 * t)
  const u = ease(x - X)
  const v = ease(y - Y)
  const w = ease(z - Z)
  const row = (j: number, k: number) => lerp(hash(X, Y + j, Z + k, seed), hash(X + 1, Y + j, Z + k, seed), u)
  return lerp(lerp(row(0, 0), row(1, 0), v), lerp(row(0, 1), row(1, 1), v), w)
}

// ===== 덩어리 =====
const around = (list: number[][]) => [0, 1, 2, 3, 4, 5].map((i) => (i < 3 ? Math.min(...list.map((b) => b[i]!)) : Math.max(...list.map((b) => b[i]!))))
const grow = (b: number[], k: number) => b.map((v, i) => (i < 3 ? v - k : v + k))

/** 길쭉한 공 */
export const ball = (cx: number, cy: number, cz: number, rx: number, ry = rx, rz = rx): Solid => ({
  d: (x, y, z) => {
    const a = (x - cx) / rx
    const b = (y - cy) / ry
    const c = (z - cz) / rz
    const k0 = Math.sqrt(a * a + b * b + c * c)
    const k1 = Math.sqrt((a / rx) ** 2 + (b / ry) ** 2 + (c / rz) ** 2)
    return k1 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1
  },
  box: [cx - rx, cy - ry, cz - rz, cx + rx, cy + ry, cz + rz],
})
/** 양 끝 굵기가 다른 둥근 막대 */
export function rod(a: V3, ra: number, b: V3, rb: number): Solid {
  const [ax, ay, az] = a
  const vx = b[0] - ax
  const vy = b[1] - ay
  const vz = b[2] - az
  const len = vx * vx + vy * vy + vz * vz || 1e-9
  return {
    d: (x, y, z) => {
      const px = x - ax
      const py = y - ay
      const pz = z - az
      const h = clamp((px * vx + py * vy + pz * vz) / len)
      return Math.sqrt((px - vx * h) ** 2 + (py - vy * h) ** 2 + (pz - vz * h) ** 2) - lerp(ra, rb, h)
    },
    box: around([grow([...a, ...a], ra), grow([...b, ...b], rb)]),
  }
}
/** 모서리가 둥근 상자 (h 는 반 너비) */
export const block = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, r: number): Solid => ({
  d: (x, y, z) => {
    const a = Math.abs(x - cx) - hx + r
    const b = Math.abs(y - cy) - hy + r
    const c = Math.abs(z - cz) - hz + r
    return Math.sqrt(Math.max(a, 0) ** 2 + Math.max(b, 0) ** 2 + Math.max(c, 0) ** 2) + Math.min(Math.max(a, b, c), 0) - r
  },
  box: [cx - hx, cy - hy, cz - hz, cx + hx, cy + hy, cz + hz],
})
const softMin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}
/** 여럿을 k 만큼 부드럽게 이어 붙인다 */
export const join = (k: number, ...list: Solid[]): Solid => ({
  d: (x, y, z) => list.reduce((m, s) => softMin(m, s.d(x, y, z), k), 1e9),
  box: grow(around(list.map((s) => s.box)), k * 0.25),
})
/** a 에서 나머지를 파낸다 */
export const carve = (k: number, a: Solid, ...list: Solid[]): Solid => ({
  d: (x, y, z) => list.reduce((m, s) => -softMin(-m, s.d(x, y, z), k), a.d(x, y, z)),
  box: a.box,
})
/** 손으로 주무른 울퉁불퉁함 */
export const lumpy = (s: Solid, amp: number, freq: number, seed: number): Solid => ({
  d: (x, y, z) => {
    const v = s.d(x, y, z)
    return v > amp * 6 ? v - amp : v + (noise(x * freq, y * freq, z * freq, seed) - 0.5) * 2 * amp
  },
  box: grow(s.box, amp),
})

/** x → y → z 차례로 돌리는 행렬 (가로줄부터) */
const turnMatrix = ([a, b, c]: V3) => {
  const [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)] as const
  return [cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa, sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa, -sb, cb * sa, cb * ca]
}
const apply = (m: number[], x: number, y: number, z: number): V3 => [m[0]! * x + m[1]! * y + m[2]! * z, m[3]! * x + m[4]! * y + m[5]! * z, m[6]! * x + m[7]! * y + m[8]! * z]
/** 옮기고 돌린다 */
export function place(s: Solid, at: V3, turn: V3 = [0, 0, 0]): Solid {
  const m = turnMatrix(turn)
  const back = [m[0]!, m[3]!, m[6]!, m[1]!, m[4]!, m[7]!, m[2]!, m[5]!, m[8]!]
  const corners: number[][] = []
  for (const x of [s.box[0]!, s.box[3]!])
    for (const y of [s.box[1]!, s.box[4]!])
      for (const z of [s.box[2]!, s.box[5]!]) {
        const q = apply(m, x, y, z).map((v, i) => v + at[i]!)
        corners.push([...q, ...q])
      }
  return { d: (x, y, z) => s.d(...apply(back, x - at[0], y - at[1], z - at[2])), box: around(corners) }
}

// ===== 면 뽑기 =====
/** 칸마다 점 하나를 표면 위에 놓고 이웃 칸과 잇는다 (surface nets) */
function surface(s: Solid, cell: number) {
  const margin = cell * 1.6
  const x0 = s.box[0]! - margin
  const y0 = s.box[1]! - margin
  const z0 = s.box[2]! - margin
  const nx = Math.ceil((s.box[3]! + margin - x0) / cell) + 1
  const ny = Math.ceil((s.box[4]! + margin - y0) / cell) + 1
  const nz = Math.ceil((s.box[5]! + margin - z0) / cell) + 1
  const id = (i: number, j: number, k: number) => i + nx * (j + ny * k)
  const field = new Float32Array(nx * ny * nz)
  // 굵은 덩어리로 훑어 표면에서 먼 곳은 건너뛴다
  const B = 5
  for (let K = 0; K < nz; K += B)
    for (let J = 0; J < ny; J += B)
      for (let I = 0; I < nx; I += B) {
        const mid = B / 2 - 0.5
        const c = s.d(x0 + (I + mid) * cell, y0 + (J + mid) * cell, z0 + (K + mid) * cell)
        const far = Math.abs(c) > B * cell * 1.35
        for (let k = K; k < Math.min(nz, K + B); k++)
          for (let j = J; j < Math.min(ny, J + B); j++) for (let i = I; i < Math.min(nx, I + B); i++) field[id(i, j, k)] = far ? c : s.d(x0 + i * cell, y0 + j * cell, z0 + k * cell)
      }

  const pos: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  const vert = new Int32Array(nx * ny * nz).fill(-1)
  const EDGES = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]] as const
  const f = new Float32Array(8)
  const e = cell * 0.35
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let inside = 0
        for (let q = 0; q < 8; q++) {
          f[q] = field[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]!
          if (f[q]! < 0) inside++
        }
        if (!inside || inside === 8) continue
        const sum = [0, 0, 0]
        let n = 0
        for (const [a, b] of EDGES) {
          const u = f[a]!
          const v = f[b]!
          if (u < 0 === v < 0) continue
          const t = u / (u - v)
          for (let q = 0; q < 3; q++) sum[q]! += lerp((a >> q) & 1, (b >> q) & 1, t)
          n++
        }
        let x = x0 + (i + sum[0]! / n) * cell
        let y = y0 + (j + sum[1]! / n) * cell
        let z = z0 + (k + sum[2]! / n) * cell
        const slope = (): [number, number, number, number] => {
          const gx = s.d(x + e, y, z) - s.d(x - e, y, z)
          const gy = s.d(x, y + e, z) - s.d(x, y - e, z)
          const gz = s.d(x, y, z + e) - s.d(x, y, z - e)
          const l = Math.hypot(gx, gy, gz) || 1
          return [gx / l, gy / l, gz / l, l]
        }
        // 한 번 표면으로 끌어당긴 뒤 그 자리의 방향을 쓴다
        const [ax, ay, az, l] = slope()
        const step = clamp(s.d(x, y, z) / Math.max(0.4, l / (2 * e)), -cell * 0.6, cell * 0.6)
        x -= ax * step
        y -= ay * step
        z -= az * step
        const [bx, by, bz] = slope()
        vert[id(i, j, k)] = pos.length / 3
        pos.push(x, y, z)
        nor.push(bx, by, bz)
      }
  const quad = (a: number, b: number, c: number, d: number) => {
    if (a >= 0 && b >= 0 && c >= 0 && d >= 0) idx.push(a, b, c, a, c, d)
  }
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const a = field[id(i, j, k)]! < 0
        const v = (di: number, dj: number, dk: number) => vert[id(i - di, j - dj, k - dk)]!
        if (a !== field[id(i + 1, j, k)]! < 0) quad(v(0, 1, 1), v(0, 0, 1), v(0, 0, 0), v(0, 1, 0))
        if (a !== field[id(i, j + 1, k)]! < 0) quad(v(1, 0, 1), v(1, 0, 0), v(0, 0, 0), v(0, 0, 1))
        if (a !== field[id(i, j, k + 1)]! < 0) quad(v(1, 1, 0), v(0, 1, 0), v(0, 0, 0), v(1, 0, 0))
      }
  return { pos, nor, idx }
}

// ===== 모델 하나 =====
/** 다 빚은 모델. 점마다 자리 · 방향 · 색 · [그늘, 비침, 빛남, 윤] · [결 번호, 결의 가로, 결의 세로, 탈 1 · 나는 잎 2] · [조각의 가운데, 조각 번호] */
export interface Baked {
  pos: Float32Array
  nor: Float32Array
  col: Float32Array
  dat: Float32Array
  mat: Float32Array
  /** 풀려 흩어지는 모델(적)에만 있다 */
  piece?: Float32Array
  idx: Uint32Array
}
export interface Skin {
  trans?: number
  glow?: number
  gloss?: number
  grain?: number
  /** 면을 뽑는 칸 크기 (없으면 모델의 것) */
  cell?: number
  /** 그늘에 곱하는 값 */
  shade?: number
  uv?: (x: number, y: number, z: number) => [number, number]
}
export interface TubeOpt extends Skin {
  sides: number
  seg: number
  color: (t: number, a: number) => Color
  ao?: (t: number) => number
  /** 겉에 난 골의 수 · 깊이 · 꼬임 */
  lobes?: number
  amp?: number
  twist?: number
  /** 바깥쪽(out)으로 납작하게 누른 정도 */
  flat?: number
  out?: V3
  cap?: boolean
  /** 한 바퀴를 도는 동안 결의 세로 길이 */
  around?: number
}

const unit = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}
const cross = (u: V3, v: V3): V3 => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** 점들을 부드럽게 잇는 길 (카트멀-롬) */
const curve = (pts: V3[]) => (t: number): V3 => {
  const q = Math.min(pts.length - 1.0001, t * (pts.length - 1))
  const i = Math.floor(q)
  const f = q - i
  const at = (k: number) => pts[clamp(k, 0, pts.length - 1)]!
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
  return [0, 1, 2].map((k) => 0.5 * (2 * b[k]! + (c[k]! - a[k]!) * f + (2 * a[k]! - 5 * b[k]! + 4 * c[k]! - d[k]!) * f * f + (3 * b[k]! - a[k]! - 3 * c[k]! + d[k]!) * f * f * f)) as V3
}

export class Clay {
  /** piece: 붙일 때의 조각. 점은 다 붙인 뒤에 한꺼번에 뽑으므로 그때 적어 두지 않으면 모두 마지막 조각이 된다 */
  private readonly parts: { s: Solid; paint: Paint; o: Skin; piece: number[] }[] = []
  private readonly pos: number[] = []
  private readonly nor: number[] = []
  private readonly col: number[] = []
  private readonly dat: number[] = []
  private readonly mat: number[] = []
  private readonly piece: number[] = []
  private readonly idx: number[] = []
  private pieces = 0
  private now = [0, 0, 0, 0]

  constructor(
    private readonly cell: number,
    /** 바닥에 서 있나 (바닥 가까이가 그늘진다) */
    private readonly grounded = true,
  ) {}

  /** 지금부터 붙이는 것은 한 조각이다: 쓰러질 때 이 자리를 가운데로 함께 날아간다 */
  begin(center: V3) {
    this.now = [...center, ++this.pieces]
  }
  /** 지금부터 붙이는 것은 쓰러지자마자 이 자리로 사그라든다 (속의 어둠) */
  beginCore(center: V3 = [0, 0.6, 0]) {
    this.now = [...center, -1]
  }
  private vertex(p: V3, n: V3, c: Color, dat: number[], mat: number[], piece = this.now) {
    this.pos.push(...p)
    this.nor.push(...n)
    this.col.push(...c)
    this.dat.push(...dat)
    this.mat.push(...mat)
    this.piece.push(...piece)
  }

  add(s: Solid, paint: Paint, o: Skin = {}) {
    this.parts.push({ s, paint, o, piece: this.now })
    return this
  }

  /** 굽은 길을 따라 굵기가 변하는 관 */
  tube(pts: V3[], radius: (t: number) => number, o: TubeOpt) {
    const at = curve(pts)
    const { sides, seg } = o
    const flat = o.flat ?? 1
    const lobes = o.lobes ?? 0
    const amp = o.amp ?? 0.16
    const first = this.pos.length / 3
    const vScale = o.around ?? Math.max(radius(0.2), radius(0.5)) * 6.28
    const skin = [o.trans ?? 0, o.glow ?? 0, o.gloss ?? 0.25]
    let ref: V3 = o.out ?? [0.31, 0.2, 0.93]
    let len = 0
    let prev = at(0)
    for (let j = 0; j <= seg; j++) {
      const t = j / seg
      const c = at(t)
      const along = minus(at(Math.min(1, t + 0.02)), at(Math.max(0, t - 0.02)))
      const T = unit(along)
      if (Math.abs(dot(ref, T)) > 0.97) ref = [ref[1], ref[2], ref[0]]
      const q = dot(ref, T)
      const N = unit([ref[0] - T[0] * q, ref[1] - T[1] * q, ref[2] - T[2] * q])
      const S = cross(T, N)
      const r0 = radius(t)
      const taper = (radius(Math.min(1, t + 0.02)) - radius(Math.max(0, t - 0.02))) / (Math.hypot(...along) || 1)
      ref = N
      len += Math.hypot(...minus(c, prev))
      prev = c
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2
        const ph = a * lobes + (o.twist ?? 0) * t
        const r = r0 * (lobes ? 1 + amp * Math.cos(ph) : 1)
        const dr = -r0 * amp * lobes * Math.sin(ph)
        const ca = Math.cos(a)
        const sa = Math.sin(a)
        const x = r * ca * flat
        const y = r * sa
        const nx = (r * ca + dr * sa) / flat
        const ny = r * sa - dr * ca
        const nl = Math.hypot(nx, ny) || 1
        this.vertex(
          [0, 1, 2].map((k) => c[k]! + N[k]! * x + S[k]! * y) as V3,
          unit([0, 1, 2].map((k) => (N[k]! * nx + S[k]! * ny) / nl - T[k]! * taper) as V3),
          o.color(t, a),
          [(o.ao?.(t) ?? 1) * (lobes ? 0.72 + 0.28 * Math.cos(ph) : 1), ...skin],
          [o.grain ?? GRAIN.straw, len, (i / sides) * vScale, 0],
        )
        if (j < seg && i < sides) {
          const A = first + j * (sides + 1) + i
          const D = A + sides + 1
          this.idx.push(A, A + 1, D + 1, A, D + 1, D)
        }
      }
    }
    if (o.cap)
      for (const end of [0, 1]) {
        const c = at(end)
        const T = unit(minus(at(end ? 1 : 0.03), at(end ? 0.97 : 0)))
        const k = this.pos.length / 3
        const s = end ? 1 : -1
        this.vertex(c, [T[0] * s, T[1] * s, T[2] * s], o.color(end, 0), [o.ao?.(end) ?? 1, ...skin], [GRAIN.plain, 0, 0, 0])
        const ring = first + (end ? seg : 0) * (sides + 1)
        for (let i = 0; i < sides; i++) this.idx.push(k, ring + i, ring + i + 1)
      }
  }

  /** 얇은 판 하나 (양면). at 은 가로 u · 세로 v (0~1)의 자리 */
  sheet(nu: number, nv: number, at: (u: number, v: number) => V3, color: (u: number, v: number) => Color, o: Skin = {}) {
    const e = 0.004
    for (const side of [1, -1]) {
      const first = this.pos.length / 3
      for (let j = 0; j <= nv; j++)
        for (let i = 0; i <= nu; i++) {
          const [u, v] = [i / nu, j / nv]
          const p = at(u, v)
          const across = minus(at(Math.min(1, u + e), v), at(Math.max(0, u - e), v))
          const down = minus(at(u, Math.min(1, v + e)), at(u, Math.max(0, v - e)))
          const n = unit(cross(down, across)).map((k) => k * side) as V3
          this.vertex(p.map((k, q) => k + n[q]! * 0.0015) as V3, n, color(u, v), [1, o.trans ?? 0, o.glow ?? 0, o.gloss ?? 0.1], [o.grain ?? GRAIN.plain, p[0], p[1], 0])
          if (i < nu && j < nv) {
            const a = first + j * (nu + 1) + i
            this.idx.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2)
          }
        }
    }
  }

  /** 이 모델은 통째로 날갯짓한다 (draw.ts 점 셰이더의 mat.w) */
  wings() {
    for (let i = 3; i < this.mat.length; i += 4) this.mat[i] = 2
  }

  /** 따로 빚은 탈을 돌리고 옮겨 붙인다. 통째로 한 조각이 되고, 탈 뒤의 어둠만 몸속의 어둠처럼 사그라든다 */
  attachMask(o: Baked, at: V3, turn: V3, size: number) {
    const m = turnMatrix(turn)
    const first = this.pos.length / 3
    this.begin(at)
    const dark = [...at, -1]
    for (let i = 0; i < o.pos.length / 3; i++) {
      const p = apply(m, o.pos[i * 3]!, o.pos[i * 3 + 1]!, o.pos[i * 3 + 2]!)
      this.vertex(
        [p[0] * size + at[0], p[1] * size + at[1], p[2] * size + at[2]],
        apply(m, o.nor[i * 3]!, o.nor[i * 3 + 1]!, o.nor[i * 3 + 2]!),
        [...o.col.subarray(i * 3, i * 3 + 3)],
        [...o.dat.subarray(i * 4, i * 4 + 4)],
        [...o.mat.subarray(i * 4, i * 4 + 3), 1],
        (o.piece?.[i * 4 + 3] ?? 0) < 0 ? dark : this.now,
      )
    }
    for (const i of o.idx) this.idx.push(first + i)
  }

  /** 가장 가까운 덩어리까지의 거리 */
  private nearest(x: number, y: number, z: number) {
    let m = this.grounded ? y + 0.02 : 9
    for (const { s } of this.parts) {
      const b = s.box
      const dx = Math.max(b[0]! - x, 0, x - b[3]!)
      const dy = Math.max(b[1]! - y, 0, y - b[4]!)
      const dz = Math.max(b[2]! - z, 0, z - b[5]!)
      if (m > 0 && dx * dx + dy * dy + dz * dz > m * m) continue
      m = Math.min(m, s.d(x, y, z))
    }
    return m
  }
  /** 옴폭한 곳일수록 어둡다 */
  private shade(p: V3, n: V3) {
    let o = 0
    let w = 1
    for (const h of [0.04, 0.09, 0.17, 0.3]) {
      const d = this.nearest(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h)
      o += (w * Math.max(0, h - Math.max(d, -0.05))) / h
      w *= 0.72
    }
    return Math.max(0.12, 1 - o * 0.42)
  }

  bake(): Baked {
    for (const { s, paint, o, piece } of this.parts) {
      const m = surface(s, o.cell ?? this.cell)
      const first = this.pos.length / 3
      for (let i = 0; i < m.pos.length; i += 3) {
        const p = m.pos.slice(i, i + 3) as V3
        const n = m.nor.slice(i, i + 3) as V3
        const [u, v] = o.uv ? o.uv(...p) : [p[0], p[1]]
        this.vertex(p, n, paint(...p, ...n), [this.shade(p, n) * (o.shade ?? 1), o.trans ?? 0, o.glow ?? 0, o.gloss ?? 0.2], [o.grain ?? GRAIN.plain, u, v, 0], piece)
      }
      for (const i of m.idx) this.idx.push(first + i)
    }
    this.faceOut()
    return {
      pos: new Float32Array(this.pos),
      nor: new Float32Array(this.nor),
      col: new Float32Array(this.col),
      dat: new Float32Array(this.dat),
      mat: new Float32Array(this.mat),
      ...(this.pieces ? { piece: new Float32Array(this.piece) } : {}),
      idx: new Uint32Array(this.idx),
    }
  }
  /** 뒤집힌 삼각형을 바깥으로 돌린다 */
  private faceOut() {
    const { pos, nor, idx } = this
    const at = (list: number[], i: number) => list.slice(i * 3, i * 3 + 3) as V3
    for (let k = 0; k < idx.length; k += 3) {
      const [a, b, c] = [idx[k]!, idx[k + 1]!, idx[k + 2]!]
      const face = cross(minus(at(pos, b), at(pos, a)), minus(at(pos, c), at(pos, a)))
      if (dot(face, at(nor, a)) + dot(face, at(nor, b)) + dot(face, at(nor, c)) < 0) {
        idx[k + 1] = c
        idx[k + 2] = b
      }
    }
  }
}
