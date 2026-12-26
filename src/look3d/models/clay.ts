/**
 * 점토 빚기: 거리 함수로 덩어리를 만들어 부드럽게 이어 붙이고, 매끈한 면으로 뽑는다. 다발과 가지는 굽은 관으로 바로 만든다.
 * 화면을 모른다: 켤 때 워커(bake.ts)에서 돈다.
 */

export type V3 = [number, number, number]
/** 표면까지의 거리(안쪽은 음수)와 그 덩어리를 감싸는 상자 [작은 x y z, 큰 x y z] */
export interface Solid {
  d: (x: number, y: number, z: number) => number
  box: number[]
  /** 점마다 d 와 똑같은 값을 out 에 적는다. 하나씩 부르는 것보다 훨씬 빠르다. 없으면 d 를 하나씩 부른다 */
  all?: (at: Spots, out: Float64Array) => void
  /** [a, b]: 상자에서 g 만큼 떨어진 점의 d 는 a * g - b 보다 작지 않다. 멀어서 닿지 않는 것을 재지 않고 건너뛸 때 쓴다. 없으면 모르는 것이라 늘 잰다 */
  sure?: readonly [number, number]
}
/** 한꺼번에 재는 점들. box 는 점을 모두 감싸는 상자다 (measure 가 적는다) */
export interface Spots {
  n: number
  x: Float64Array
  y: Float64Array
  z: Float64Array
  box: number[]
}
export type Color = number[]
/** 자리와 면의 방향에 따라 다른 색 */
export type Paint = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => Color

/** 표면의 결 (draw.ts 의 조각 셰이더와 같은 번호) */
export const GRAIN = { plain: 0, straw: 1, wood: 2, bark: 3, moss: 4, cloth: 5 } as const

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
export const mix = (a: Color, b: Color, t: number): Color => {
  const k = clamp(t)
  return [lerp(a[0]!, b[0]!, k), lerp(a[1]!, b[1]!, k), lerp(a[2]!, b[2]!, k)]
}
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
const ease = (t: number) => t * t * (3 - 2 * t)
/** 이어지는 잡음 (0~1) */
export function noise(x: number, y: number, z: number, seed = 0) {
  const X = Math.floor(x)
  const Y = Math.floor(y)
  const Z = Math.floor(z)
  const u = ease(x - X)
  const v = ease(y - Y)
  const a = lerp(lerp(hash(X, Y, Z, seed), hash(X + 1, Y, Z, seed), u), lerp(hash(X, Y + 1, Z, seed), hash(X + 1, Y + 1, Z, seed), u), v)
  const b = lerp(lerp(hash(X, Y, Z + 1, seed), hash(X + 1, Y, Z + 1, seed), u), lerp(hash(X, Y + 1, Z + 1, seed), hash(X + 1, Y + 1, Z + 1, seed), u), v)
  return lerp(a, b, ease(z - Z))
}

// ===== 한꺼번에 재기 =====
// 거리 함수는 모델 하나에 수십만 번 불린다. 점을 하나씩 넘기면 셈보다 넘기는 데 시간이 더 든다.
// 갓 켠 브라우저는 자주 도는 함수를 그때그때 기계어로 옮기고, 느린 기기에서는 그 값이 셈만큼 크다: 자주 도는 것은 작은 함수로 두고 점을 한 묶음씩 넘긴다
/** 한 묶음의 점 수: 적으면 서로 가까이 모여, 멀리 있는 덩어리를 통째로 건너뛸 수 있다 */
const MANY = 128
export const spots = (n: number): Spots => ({ n, x: new Float64Array(n), y: new Float64Array(n), z: new Float64Array(n), box: [] })
/** 셈하는 동안 빌리고 돌려주는 자리: 부를 때마다 새로 만들면 치우는 데 시간이 든다 */
const spare: Float64Array[] = []
export const borrow = () => spare.pop() ?? new Float64Array(MANY)
export const giveBack = (a: Float64Array) => void spare.push(a)
/** 점들을 감싸는 상자를 적는다 */
function wrap(at: Spots) {
  let ax = 1e9
  let ay = 1e9
  let az = 1e9
  let bx = -1e9
  let by = -1e9
  let bz = -1e9
  for (let i = 0; i < at.n; i++) {
    const x = at.x[i]!
    const y = at.y[i]!
    const z = at.z[i]!
    if (x < ax) ax = x
    if (x > bx) bx = x
    if (y < ay) ay = y
    if (y > by) by = y
    if (z < az) az = z
    if (z > bz) bz = z
  }
  at.box = [ax, ay, az, bx, by, bz]
}
/** 한 묶음의 점마다 s 까지의 거리를 out 에 적는다 */
export function each(s: Solid, at: Spots, out: Float64Array) {
  if (s.all) return s.all(at, out)
  for (let i = 0; i < at.n; i++) out[i] = s.d(at.x[i]!, at.y[i]!, at.z[i]!)
}
/** 재는 자리와 잰 값: 묶음마다 다시 쓴다 */
const probe = spots(MANY)
const got = new Float64Array(MANY)
function ask(s: Solid, n: number) {
  probe.n = n
  wrap(probe)
  each(s, probe, got)
}
/** 상자 a 안의 어느 점에서도 s 까지의 거리는 이보다 작지 않다 */
export function atLeast({ sure, box: b }: Solid, a: number[]) {
  if (!sure) return -Infinity
  const x = Math.max(b[0]! - a[3]!, 0, a[0]! - b[3]!)
  const y = Math.max(b[1]! - a[4]!, 0, a[1]! - b[4]!)
  const z = Math.max(b[2]! - a[5]!, 0, a[2]! - b[5]!)
  const gap = Math.sqrt(x * x + y * y + z * z)
  return gap > 0 ? sure[0] * gap - sure[1] : -Infinity
}
/** 점이 몇이든 한 묶음씩 잰다. 이웃한 점이 잇달아 있을수록 빠르다 */
export function measure(s: Solid, { n, x, y, z }: Spots) {
  const out = new Float64Array(n)
  for (let i = 0; i < n; i += MANY) {
    const to = Math.min(n, i + MANY)
    probe.x.set(x.subarray(i, to))
    probe.y.set(y.subarray(i, to))
    probe.z.set(z.subarray(i, to))
    ask(s, to - i)
    out.set(got.subarray(0, to - i), i)
  }
  return out
}
/** 한 점을 앞뒤로 재면 여섯 자리다 */
const SIX = Math.floor(MANY / 6)
/** 점마다 거리가 늘어나는 쪽(길이 1, x y z 씩)과 그 가파르기. 앞뒤로 e 만큼 떨어진 자리를 잰다 */
export function slopes(s: Solid, at: Spots, e: number) {
  const dir = new Float64Array(at.n * 3)
  const steep = new Float64Array(at.n)
  for (let i = 0; i < at.n; i += SIX) lean(s, at, i, Math.min(at.n, i + SIX), e, dir, steep)
  return { dir, steep }
}
function lean(s: Solid, at: Spots, from: number, to: number, e: number, dir: Float64Array, steep: Float64Array) {
  const { x, y, z } = probe
  for (let i = from; i < to; i++) {
    const q = (i - from) * 6
    for (let k = q; k < q + 6; k++) {
      x[k] = at.x[i]!
      y[k] = at.y[i]!
      z[k] = at.z[i]!
    }
    x[q] = at.x[i]! + e
    x[q + 1] = at.x[i]! - e
    y[q + 2] = at.y[i]! + e
    y[q + 3] = at.y[i]! - e
    z[q + 4] = at.z[i]! + e
    z[q + 5] = at.z[i]! - e
  }
  ask(s, (to - from) * 6)
  for (let i = from; i < to; i++) {
    const q = (i - from) * 6
    const gx = got[q]! - got[q + 1]!
    const gy = got[q + 2]! - got[q + 3]!
    const gz = got[q + 4]! - got[q + 5]!
    const l = Math.hypot(gx, gy, gz) || 1
    dir[i * 3] = gx / l
    dir[i * 3 + 1] = gy / l
    dir[i * 3 + 2] = gz / l
    steep[i] = l
  }
}

// ===== 덩어리 =====
const around = (list: number[][]) => [0, 1, 2, 3, 4, 5].map((i) => (i < 3 ? Math.min(...list.map((b) => b[i]!)) : Math.max(...list.map((b) => b[i]!))))
const grow = (b: number[], k: number) => b.map((v, i) => (i < 3 ? v - k : v + k))

// all 의 고리는 덩어리마다 따로 적는다: 한 고리를 나눠 쓰면 d 가 그 안에 펼쳐지지 않아 느리다
/** 길쭉한 공 */
export function ball(cx: number, cy: number, cz: number, rx: number, ry = rx, rz = rx): Solid {
  const d = (x: number, y: number, z: number) => {
    const a = (x - cx) / rx
    const b = (y - cy) / ry
    const c = (z - cz) / rz
    const p = a / rx
    const q = b / ry
    const r = c / rz
    const k0 = Math.sqrt(a * a + b * b + c * c)
    const k1 = Math.sqrt(p * p + q * q + r * r)
    return k1 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1
  }
  return {
    d,
    all: ({ n, x, y, z }, out) => {
      for (let i = 0; i < n; i++) out[i] = d(x[i]!, y[i]!, z[i]!)
    },
    box: [cx - rx, cy - ry, cz - rz, cx + rx, cy + ry, cz + rz],
    // 길쭉할수록 거리가 작게 나온다: 짧은 반지름과 긴 반지름의 비보다 작아지지는 않는다
    sure: [Math.min(rx, ry, rz) / Math.max(rx, ry, rz), 0],
  }
}
/** 양 끝 굵기가 다른 둥근 막대 */
export function rod(a: V3, ra: number, b: V3, rb: number): Solid {
  const [ax, ay, az] = a
  const vx = b[0] - ax
  const vy = b[1] - ay
  const vz = b[2] - az
  const len = vx * vx + vy * vy + vz * vz || 1e-9
  const d = (x: number, y: number, z: number) => {
    const px = x - ax
    const py = y - ay
    const pz = z - az
    const h = clamp((px * vx + py * vy + pz * vz) / len)
    const qx = px - vx * h
    const qy = py - vy * h
    const qz = pz - vz * h
    return Math.sqrt(qx * qx + qy * qy + qz * qz) - lerp(ra, rb, h)
  }
  return {
    d,
    all: ({ n, x, y, z }, out) => {
      for (let i = 0; i < n; i++) out[i] = d(x[i]!, y[i]!, z[i]!)
    },
    box: around([grow([...a, ...a], ra), grow([...b, ...b], rb)]),
    sure: [1, 0],
  }
}
/** 모서리가 둥근 상자 (h 는 반 너비) */
export function block(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, r: number): Solid {
  const d = (x: number, y: number, z: number) => {
    const a = Math.abs(x - cx) - hx + r
    const b = Math.abs(y - cy) - hy + r
    const c = Math.abs(z - cz) - hz + r
    const p = Math.max(a, 0)
    const q = Math.max(b, 0)
    const s = Math.max(c, 0)
    return Math.sqrt(p * p + q * q + s * s) + Math.min(Math.max(a, b, c), 0) - r
  }
  return {
    d,
    all: ({ n, x, y, z }, out) => {
      for (let i = 0; i < n; i++) out[i] = d(x[i]!, y[i]!, z[i]!)
    },
    box: [cx - hx, cy - hy, cz - hz, cx + hx, cy + hy, cz + hz],
    sure: [1, 0],
  }
}
/** 둘 가운데 작은 것. 차이가 k 보다 작으면 둥글게 이어 조금 더 작다 */
export const softMin = (a: number, b: number, k: number) => {
  const m = b < a ? b : a
  const apart = Math.abs(a - b)
  if (apart >= k) return m
  const h = (k - apart) / k
  return m - h * h * k * 0.25
}
/** 점마다 out 에 v 를 부드럽게 잇고, 가장 먼 값을 돌려준다 */
export function blend(out: Float64Array, v: Float64Array, n: number, k: number) {
  let far = -1e9
  for (let i = 0; i < n; i++) {
    const m = softMin(out[i]!, v[i]!, k)
    out[i] = m
    if (m > far) far = m
  }
  return far
}
/** 점마다 out 에서 v 를 파낸다 */
function dig(out: Float64Array, v: Float64Array, n: number, k: number) {
  for (let i = 0; i < n; i++) out[i] = -softMin(-out[i]!, v[i]!, k)
}
export function lowest(out: Float64Array, n: number) {
  let low = 1e9
  for (let i = 0; i < n; i++) if (out[i]! < low) low = out[i]!
  return low
}
export function highest(out: Float64Array, n: number) {
  let far = -1e9
  for (let i = 0; i < n; i++) if (out[i]! > far) far = out[i]!
  return far
}
/** 이어 붙인 것은 가장 가까운 것보다 k 넘게 가까워지지 않는다 */
export const sureOf = (k: number, list: Solid[]): Solid['sure'] => (list.every((s) => s.sure) ? [Math.min(...list.map((s) => s.sure![0])), Math.max(...list.map((s) => s.sure![1])) + k] : undefined)
/** 여럿을 k 만큼 부드럽게 이어 붙인다 */
export const join = (k: number, ...list: Solid[]): Solid => ({
  d: (x, y, z) => list.reduce((m, s) => softMin(m, s.d(x, y, z), k), 1e9),
  all: (at, out) => {
    const v = borrow()
    each(list[0]!, at, out)
    let far = highest(out, at.n)
    for (let i = 1; i < list.length; i++) {
      if (atLeast(list[i]!, at.box) >= far + k) continue
      each(list[i]!, at, v)
      far = blend(out, v, at.n, k)
    }
    giveBack(v)
  },
  box: grow(around(list.map((s) => s.box)), k * 0.25),
  sure: sureOf(k, list),
})
/** a 에서 나머지를 파낸다 */
export const carve = (k: number, a: Solid, ...list: Solid[]): Solid => ({
  d: (x, y, z) => list.reduce((m, s) => -softMin(-m, s.d(x, y, z), k), a.d(x, y, z)),
  all: (at, out) => {
    const v = borrow()
    each(a, at, out)
    // 파낼수록 겉에서 멀어지기만 하므로 처음 값으로 가려도 된다
    const low = lowest(out, at.n)
    for (const s of list) {
      if (atLeast(s, at.box) + low >= k) continue
      each(s, at, v)
      dig(out, v, at.n, k)
    }
    giveBack(v)
  },
  box: a.box,
  sure: a.sure,
})
/** 손으로 주무른 울퉁불퉁함 */
export function lumpy(s: Solid, amp: number, freq: number, seed: number): Solid {
  const bump = (v: number, x: number, y: number, z: number) => (v > amp * 6 ? v - amp : v + (noise(x * freq, y * freq, z * freq, seed) - 0.5) * 2 * amp)
  return {
    d: (x, y, z) => bump(s.d(x, y, z), x, y, z),
    all: (at, out) => {
      each(s, at, out)
      const { n, x, y, z } = at
      for (let i = 0; i < n; i++) out[i] = bump(out[i]!, x[i]!, y[i]!, z[i]!)
    },
    box: grow(s.box, amp),
    sure: s.sure && [s.sure[0], s.sure[1] + amp],
  }
}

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
  return {
    d: (x, y, z) => s.d(...apply(back, x - at[0], y - at[1], z - at[2])),
    all: ({ n, x, y, z }, out) => {
      const to: Spots = { n, x: borrow(), y: borrow(), z: borrow(), box: [] }
      for (let i = 0; i < n; i++) {
        const q = apply(back, x[i]! - at[0], y[i]! - at[1], z[i]! - at[2])
        to.x[i] = q[0]
        to.y[i] = q[1]
        to.z[i] = q[2]
      }
      wrap(to)
      each(s, to, out)
      giveBack(to.x)
      giveBack(to.y)
      giveBack(to.z)
    },
    box: around(corners),
    sure: s.sure,
  }
}

// ===== 면 뽑기 =====
/** 칸의 모서리 열둘: 잇는 두 귀의 번호 */
const EDGES = [0, 1, 0, 2, 0, 4, 1, 3, 1, 5, 2, 3, 2, 6, 3, 7, 4, 5, 4, 6, 5, 7, 6, 7]
/** 공간을 나눈 한 덩어리의 칸 수 (가로 · 세로 · 깊이) */
const B = 5
/** 칸마다 점 하나를 표면 위에 놓고 이웃 칸과 잇는다 (surface nets) */
function surface(s: Solid, cell: number) {
  const margin = cell * 1.6
  const x0 = s.box[0]! - margin
  const y0 = s.box[1]! - margin
  const z0 = s.box[2]! - margin
  const nx = Math.ceil((s.box[3]! + margin - x0) / cell) + 1
  const ny = Math.ceil((s.box[4]! + margin - y0) / cell) + 1
  const nz = Math.ceil((s.box[5]! + margin - z0) / cell) + 1
  /** 세로와 깊이로 한 칸 옮길 때 번호가 느는 만큼 */
  const J = nx
  const K = nx * ny
  const field = new Float32Array(K * nz)
  /** 번호로 가로 · 세로 · 깊이를 안다 */
  const left = (q: number) => q % J
  const up = (q: number) => Math.floor((q % K) / J)
  const deep = (q: number) => Math.floor(q / K)
  /** 덩어리마다 처음 칸의 번호 */
  const lumps: number[] = []
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) lumps.push(K * k + J * j + i)

  // 덩어리의 가운데를 먼저 재어 표면에서 먼 곳은 건너뛴다
  const middle = spots(lumps.length)
  const mid = B / 2 - 0.5
  lumps.forEach((q, b) => {
    middle.x[b] = x0 + (left(q) + mid) * cell
    middle.y[b] = y0 + (up(q) + mid) * cell
    middle.z[b] = z0 + (deep(q) + mid) * cell
  })
  /** q 에서 시작해 가로 w · 세로 h 로 늘어선 점 n 개를 잴 자리에 놓는다 */
  const lay = (i: number, j: number, k: number, w: number, h: number, n: number) => {
    for (let t = 0; t < n; t++) {
      const r = Math.floor(t / w)
      probe.x[t] = x0 + (i + (t % w)) * cell
      probe.y[t] = y0 + (j + (r % h)) * cell
      probe.z[t] = z0 + (k + Math.floor(r / h)) * cell
    }
  }
  const keep = (q: number, w: number, h: number, n: number) => {
    for (let t = 0; t < n; t++) {
      const r = Math.floor(t / w)
      field[q + (t % w) + J * (r % h) + K * Math.floor(r / h)] = got[t]!
    }
  }
  measure(s, middle).forEach((v, b) => {
    const q = lumps[b]!
    const w = Math.min(B, nx - left(q))
    const h = Math.min(B, ny - up(q))
    const n = w * h * Math.min(B, nz - deep(q))
    if (Math.abs(v) > B * cell * 1.35) got.fill(v)
    else {
      lay(left(q), up(q), deep(q), w, h, n)
      ask(s, n)
    }
    keep(q, w, h, n)
  })

  // 표면이 지나는 칸: 여덟 귀의 안팎이 갈린다. 이웃한 칸이 잇달아 놓이도록 덩어리 차례로 모은다
  const cells: number[] = []
  const inside = (q: number) => (field[q]! < 0 ? 1 : 0)
  const wall = (q: number) => inside(q) + inside(q + J) + inside(q + K) + inside(q + J + K)
  const scan = (from: number, to: number) => {
    let a = wall(from)
    for (let q = from; q < to; q++) {
      const b = wall(q + 1)
      if (a + b && a + b !== 8) cells.push(q)
      a = b
    }
  }
  for (const q of lumps) {
    const w = Math.min(B, nx - 1 - left(q))
    const h = Math.min(B, ny - 1 - up(q))
    const n = Math.min(B, nz - 1 - deep(q))
    for (let r = 0; r < h * n; r++) scan(q + J * (r % h) + K * Math.floor(r / h), q + J * (r % h) + K * Math.floor(r / h) + w)
  }

  // 칸마다, 표면이 모서리를 지나는 자리들의 가운데
  const at = spots(cells.length)
  const f = new Float32Array(8)
  const settle = (c: number, q: number) => {
    for (let i = 0; i < 8; i++) f[i] = field[q + (i & 1) + J * ((i >> 1) & 1) + K * (i >> 2)]!
    let x = 0
    let y = 0
    let z = 0
    let n = 0
    for (let i = 0; i < 24; i += 2) {
      const a = EDGES[i]!
      const b = EDGES[i + 1]!
      const u = f[a]!
      const v = f[b]!
      if (u < 0 === v < 0) continue
      const t = u / (u - v)
      x += lerp(a & 1, b & 1, t)
      y += lerp((a >> 1) & 1, (b >> 1) & 1, t)
      z += lerp(a >> 2, b >> 2, t)
      n++
    }
    at.x[c] = x0 + (left(q) + x / n) * cell
    at.y[c] = y0 + (up(q) + y / n) * cell
    at.z[c] = z0 + (deep(q) + z / n) * cell
  }
  cells.forEach((q, c) => settle(c, q))
  // 한 번 표면으로 끌어당긴 뒤 그 자리의 방향을 쓴다
  const e = cell * 0.35
  const { dir, steep } = slopes(s, at, e)
  measure(s, at).forEach((v, i) => {
    const step = clamp(v / Math.max(0.4, steep[i]! / (2 * e)), -cell * 0.6, cell * 0.6)
    at.x[i]! -= dir[i * 3]! * step
    at.y[i]! -= dir[i * 3 + 1]! * step
    at.z[i]! -= dir[i * 3 + 2]! * step
  })

  // 점의 번호는 칸을 훑는 차례다
  const vert = new Int32Array(field.length).fill(-1)
  cells.forEach((q, c) => (vert[q] = c))
  const order = new Int32Array(cells.length)
  let count = 0
  vert.forEach((c, q) => {
    if (c < 0) return
    order[count] = c
    vert[q] = count++
  })
  const idx: number[] = []
  const quad = (a: number, b: number, c: number, d: number) => {
    if (a >= 0 && b >= 0 && c >= 0 && d >= 0) idx.push(a, b, c, a, c, d)
  }
  order.forEach((c) => {
    const q = cells[c]!
    if (q < K || q % K < J || q % J < 1) return
    const a = inside(q)
    if (a !== inside(q + 1)) quad(vert[q - J - K]!, vert[q - K]!, vert[q]!, vert[q - J]!)
    if (a !== inside(q + J)) quad(vert[q - 1 - K]!, vert[q - 1]!, vert[q]!, vert[q - K]!)
    if (a !== inside(q + K)) quad(vert[q - 1 - J]!, vert[q - J]!, vert[q]!, vert[q - 1]!)
  })
  /** at 과 nor 는 이웃한 점끼리 잇달아 있고, 면이 부르는 i 번째 점은 order[i] 에 있다 */
  return { at, nor: slopes(s, at, e).dir, order, idx }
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
  /** 길이를 따라(t), 둘레를 따라(a). a 를 받지 않으면 한 바퀴에 한 번만 셈한다 */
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
  const l = Math.hypot(v[0], v[1], v[2]) || 1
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
  const on = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f)
  return [on(a[0], b[0], c[0], d[0]), on(a[1], b[1], c[1], d[1]), on(a[2], b[2], c[2], d[2])]
}
/** 세 점의 차례가 뒤집혀, 면이 점들의 방향과 반대쪽을 보나 */
function flipped(pos: Float64Array | Float32Array, nor: Float64Array | Float32Array, i: number, j: number, k: number) {
  const a = i * 3
  const b = j * 3
  const c = k * 3
  const x = pos[a]!
  const y = pos[a + 1]!
  const z = pos[a + 2]!
  const ux = pos[b]! - x
  const uy = pos[b + 1]! - y
  const uz = pos[b + 2]! - z
  const vx = pos[c]! - x
  const vy = pos[c + 1]! - y
  const vz = pos[c + 2]! - z
  const fx = uy * vz - uz * vy
  const fy = uz * vx - ux * vz
  const fz = ux * vy - uy * vx
  return fx * nor[a]! + fy * nor[a + 1]! + fz * nor[a + 2]! + (fx * nor[b]! + fy * nor[b + 1]! + fz * nor[b + 2]!) + (fx * nor[c]! + fy * nor[c + 1]! + fz * nor[c + 2]!) < 0
}
/** from 번째부터의 삼각형을 점들의 방향과 같은 쪽을 보게 돌린다 */
export function outward(idx: number[] | Uint32Array, from: number, pos: Float64Array | Float32Array, nor: Float64Array | Float32Array) {
  for (let k = from; k < idx.length; k += 3) {
    const b = idx[k + 1]!
    const c = idx[k + 2]!
    if (!flipped(pos, nor, idx[k]!, b, c)) continue
    idx[k + 1] = c
    idx[k + 2] = b
  }
}
const wider = <T extends Float64Array | Float32Array>(a: T, n: number) => {
  const b = new (a.constructor as new (n: number) => T)(n)
  b.set(a)
  return b
}
/** 그늘을 재는 묶음: 겉에서 떨어진 자리들과, 거기서 가장 가까운 덩어리까지의 거리 */
const away = spots(MANY)
const near = new Float64Array(MANY)
const who = new Int32Array(MANY)
/** 지금까지 잰 것보다 상자가 가까운 점만 골라 잰다 */
function closer(s: Solid, n: number) {
  const [ax, ay, az, bx, by, bz] = s.box as [number, number, number, number, number, number]
  let k = 0
  for (let i = 0; i < n; i++) {
    const x = away.x[i]!
    const y = away.y[i]!
    const z = away.z[i]!
    const m = near[i]!
    const dx = Math.max(ax - x, 0, x - bx)
    const dy = Math.max(ay - y, 0, y - by)
    const dz = Math.max(az - z, 0, z - bz)
    if (m > 0 && dx * dx + dy * dy + dz * dz > m * m) continue
    probe.x[k] = x
    probe.y[k] = y
    probe.z[k] = z
    who[k++] = i
  }
  if (!k) return
  ask(s, k)
  for (let i = 0; i < k; i++) near[who[i]!] = Math.min(near[who[i]!]!, got[i]!)
}

interface Lump {
  s: Solid
  paint: Paint
  o: Skin
  piece: number[]
}
export class Clay {
  /** piece: 붙일 때의 조각. 점은 다 붙인 뒤에 한꺼번에 뽑으므로 그때 적어 두지 않으면 모두 마지막 조각이 된다 */
  private readonly parts: Lump[] = []
  /** 지금까지 놓은 점의 수와, 덩어리마다 뽑은 점의 수 */
  count = 0
  readonly sizes: number[] = []
  // 자리와 방향은 뒤집힌 면을 가릴 때까지 온 자릿수로 둔다
  private pos = new Float64Array(0)
  private nor = new Float64Array(0)
  private col = new Float32Array(0)
  private dat = new Float32Array(0)
  private mat = new Float32Array(0)
  private piece = new Float32Array(0)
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
  /** 점 n 개의 자리를 잡고 첫 번호를 돌려준다 */
  private more(n: number) {
    const first = this.count
    this.count += n
    if (this.count * 3 <= this.pos.length) return first
    const room = Math.max(4000, this.count * 2)
    this.pos = wider(this.pos, room * 3)
    this.nor = wider(this.nor, room * 3)
    this.col = wider(this.col, room * 3)
    this.dat = wider(this.dat, room * 4)
    this.mat = wider(this.mat, room * 4)
    this.piece = wider(this.piece, room * 4)
    return first
  }
  private vertex(p: V3, n: V3, c: Color, dat: number[], mat: number[], piece = this.now) {
    this.write(this.more(1), p, n, c, dat, mat, piece)
  }
  private write(i: number, p: V3, n: V3, c: Color, dat: number[], mat: number[], piece: number[]) {
    const a = i * 3
    const b = i * 4
    for (let k = 0; k < 3; k++) {
      this.pos[a + k] = p[k]!
      this.nor[a + k] = n[k]!
      this.col[a + k] = c[k]!
    }
    for (let k = 0; k < 4; k++) {
      this.dat[b + k] = dat[k]!
      this.mat[b + k] = mat[k]!
      this.piece[b + k] = piece[k]!
    }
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
    const first = this.more((seg + 1) * (sides + 1))
    const from = this.idx.length
    const { pos, nor, col, dat, mat, piece, now } = this
    const plain = o.color.length < 2
    const vScale = o.around ?? Math.max(radius(0.2), radius(0.5)) * 6.28
    const [trans, glow, gloss, grain] = [o.trans ?? 0, o.glow ?? 0, o.gloss ?? 0.25, o.grain ?? GRAIN.straw]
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
      const taper = (radius(Math.min(1, t + 0.02)) - radius(Math.max(0, t - 0.02))) / (Math.hypot(along[0], along[1], along[2]) || 1)
      ref = N
      len += Math.hypot(c[0] - prev[0], c[1] - prev[1], c[2] - prev[2])
      prev = c
      const ao = o.ao?.(t) ?? 1
      let color: Color = []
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
        const A = first + j * (sides + 1) + i
        const p = A * 3
        const q = A * 4
        pos[p] = c[0] + N[0] * x + S[0] * y
        pos[p + 1] = c[1] + N[1] * x + S[1] * y
        pos[p + 2] = c[2] + N[2] * x + S[2] * y
        const ux = (N[0] * nx + S[0] * ny) / nl - T[0] * taper
        const uy = (N[1] * nx + S[1] * ny) / nl - T[1] * taper
        const uz = (N[2] * nx + S[2] * ny) / nl - T[2] * taper
        const ul = Math.hypot(ux, uy, uz) || 1
        nor[p] = ux / ul
        nor[p + 1] = uy / ul
        nor[p + 2] = uz / ul
        if (!i || !plain) color = o.color(t, a)
        for (let k = 0; k < 3; k++) col[p + k] = color[k]!
        for (let k = 0; k < 4; k++) piece[q + k] = now[k]!
        dat[q] = ao * (lobes ? 0.72 + 0.28 * Math.cos(ph) : 1)
        dat[q + 1] = trans
        dat[q + 2] = glow
        dat[q + 3] = gloss
        mat[q] = grain
        mat[q + 1] = len
        mat[q + 2] = (i / sides) * vScale
        if (j < seg && i < sides) {
          const D = A + sides + 1
          this.idx.push(A, A + 1, D + 1, A, D + 1, D)
        }
      }
    }
    if (o.cap)
      for (const end of [0, 1]) {
        const c = at(end)
        const T = unit(minus(at(end ? 1 : 0.03), at(end ? 0.97 : 0)))
        const k = this.count
        const s = end ? 1 : -1
        this.vertex(c, [T[0] * s, T[1] * s, T[2] * s], o.color(end, 0), [o.ao?.(end) ?? 1, trans, glow, gloss], [GRAIN.plain, 0, 0, 0])
        const ring = first + (end ? seg : 0) * (sides + 1)
        for (let i = 0; i < sides; i++) this.idx.push(k, ring + i, ring + i + 1)
      }
    outward(this.idx, from, this.pos, this.nor)
  }

  /** 얇은 판 하나 (양면). at 은 가로 u · 세로 v (0~1)의 자리 */
  sheet(nu: number, nv: number, at: (u: number, v: number) => V3, color: (u: number, v: number) => Color, o: Skin = {}) {
    const e = 0.004
    const from = this.idx.length
    for (const side of [1, -1]) {
      const first = this.count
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
    outward(this.idx, from, this.pos, this.nor)
  }

  /** 이 모델은 통째로 날갯짓한다 (draw.ts 점 셰이더의 mat.w) */
  wings() {
    for (let i = 3; i < this.count * 4; i += 4) this.mat[i] = 2
  }

  /** 따로 빚은 탈을 돌리고 옮겨 붙인다. 통째로 한 조각이 되고, 탈 뒤의 어둠만 몸속의 어둠처럼 사그라든다 */
  attachMask(o: Baked, at: V3, turn: V3, size: number) {
    const m = turnMatrix(turn)
    const first = this.count
    const from = this.idx.length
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
    outward(this.idx, from, this.pos, this.nor)
  }

  /** 옴폭한 곳일수록 어둡다: 겉에서 조금씩 떨어진 자리마다 가장 가까운 덩어리까지의 거리를 본다 */
  private shades(p: Spots, nor: Float64Array) {
    const o = new Float64Array(p.n)
    for (let i = 0; i < p.n; i += MANY) {
      let w = 1
      for (const h of [0.04, 0.09, 0.17, 0.3]) {
        this.dim(p, nor, i, Math.min(MANY, p.n - i), h, w, o)
        w *= 0.72
      }
    }
    return o.map((v) => Math.max(0.12, 1 - v * 0.42))
  }
  /** from 부터 점 n 개에, 겉에서 h 만큼 떨어진 자리의 그늘을 w 만큼 더한다 */
  private dim(p: Spots, nor: Float64Array, from: number, n: number, h: number, w: number, o: Float64Array) {
    for (let i = 0; i < n; i++) {
      const v = from + i
      const y = p.y[v]! + nor[v * 3 + 1]! * h
      away.x[i] = p.x[v]! + nor[v * 3]! * h
      away.y[i] = y
      away.z[i] = p.z[v]! + nor[v * 3 + 2]! * h
      near[i] = this.grounded ? y + 0.02 : 9
    }
    for (const { s } of this.parts) closer(s, n)
    for (let i = 0; i < n; i++) o[from + i]! += (w * Math.max(0, h - Math.max(near[i]!, -0.05))) / h
  }

  /** 뽑은 점들의 자리와 방향을 차례대로 적는다 */
  private set(first: number, order: Int32Array, at: Spots, nor: Float64Array) {
    for (let i = 0; i < order.length; i++) {
      const c = order[i]!
      const p = (first + i) * 3
      this.pos[p] = at.x[c]!
      this.pos[p + 1] = at.y[c]!
      this.pos[p + 2] = at.z[c]!
      this.nor[p] = nor[c * 3]!
      this.nor[p + 1] = nor[c * 3 + 1]!
      this.nor[p + 2] = nor[c * 3 + 2]!
    }
  }
  /** 그 점들의 색과 결 */
  private dye(first: number, order: Int32Array, dark: Float64Array, { paint, o, piece }: Lump) {
    const { pos, nor, col, dat, mat } = this
    const { shade = 1, trans = 0, glow = 0, gloss = 0.2, grain = GRAIN.plain, uv } = o
    for (let i = 0; i < order.length; i++) {
      const p = (first + i) * 3
      const q = (first + i) * 4
      const x = pos[p]!
      const y = pos[p + 1]!
      const z = pos[p + 2]!
      const c = paint(x, y, z, nor[p]!, nor[p + 1]!, nor[p + 2]!)
      const at = uv?.(x, y, z)
      col[p] = c[0]!
      col[p + 1] = c[1]!
      col[p + 2] = c[2]!
      dat[q] = dark[order[i]!]! * shade
      dat[q + 1] = trans
      dat[q + 2] = glow
      dat[q + 3] = gloss
      mat[q] = grain
      mat[q + 1] = at ? at[0] : x
      mat[q + 2] = at ? at[1] : y
      this.piece.set(piece, q)
    }
  }

  bake(): Baked {
    for (const lump of this.parts) {
      const { at, nor, order, idx } = surface(lump.s, lump.o.cell ?? this.cell)
      const first = this.more(at.n)
      const from = this.idx.length
      this.set(first, order, at, nor)
      this.dye(first, order, this.shades(at, nor), lump)
      idx.forEach((i) => this.idx.push(first + i))
      outward(this.idx, from, this.pos, this.nor)
      this.sizes.push(at.n)
    }
    const { count } = this
    return {
      pos: new Float32Array(this.pos.subarray(0, count * 3)),
      nor: new Float32Array(this.nor.subarray(0, count * 3)),
      col: this.col.slice(0, count * 3),
      dat: this.dat.slice(0, count * 4),
      mat: this.mat.slice(0, count * 4),
      ...(this.pieces ? { piece: this.piece.slice(0, count * 4) } : {}),
      idx: new Uint32Array(this.idx),
    }
  }
}
