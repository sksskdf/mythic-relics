import * as THREE from 'three'
/** 덩어리를 매끄럽게 이어 붙여 깎는 도구: 거리 함수로 모양을 적고, 곡면 메시로 뽑는다 */
export type V3 = [number, number, number]
export type F = (x: number, y: number, z: number) => number
export const rng = (seed: number) => { let s = (seed * 2654435761) >>> 0; return () => { s = (s + 0x9e3779b9) >>> 0; let t = s ^ (s >>> 15); t = Math.imul(t, 0x85ebca6b); t ^= t >>> 13; t = Math.imul(t, 0xc2b2ae35); return ((t ^ (t >>> 16)) >>> 0) / 4294967296 } }
const h3 = (i: number, j: number, k: number) => { let t = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791)) | 0; t = Math.imul(t ^ (t >>> 13), 0x5bd1e995); return ((t ^ (t >>> 15)) >>> 0) / 4294967296 }
export const noise = (x: number, y: number, z = 0) => { const a = Math.floor(x), b = Math.floor(y), c = Math.floor(z), s = (t: number) => t * t * (3 - 2 * t), u = s(x - a), v = s(y - b), w = s(z - c), m = (p: number, q: number, t: number) => p + (q - p) * t
  const L = (k: number) => m(m(h3(a, b, c + k), h3(a + 1, b, c + k), u), m(h3(a, b + 1, c + k), h3(a + 1, b + 1, c + k), u), v); return m(L(0), L(1), w) }
export const ball = (c: V3, r: number): F => (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r
export const egg = (c: V3, r: V3): F => (x, y, z) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k0 = Math.hypot(a, b, d), k1 = Math.hypot(a / r[0], b / r[1], d / r[2]); return k1 < 1e-6 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1 }
/** 굵기가 바뀌는 막대 */
export const limb = (a: V3, b: V3, ra: number, rb: number): F => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as V3, l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1e-9; return (x, y, z) => { const px = x - a[0], py = y - a[1], pz = z - a[2], t = Math.max(0, Math.min(1, (px * d[0] + py * d[1] + pz * d[2]) / l2)); return Math.hypot(px - d[0] * t, py - d[1] * t, pz - d[2] * t) - (ra + (rb - ra) * t) } }
export const chain = (ps: V3[], r: (t: number) => number, k = 0): F => { const s = ps.slice(1).map((p, i) => limb(ps[i]!, p, r(i / (ps.length - 1)), r((i + 1) / (ps.length - 1)))); return k ? blend(k, ...s) : join(...s) }
export const box = (c: V3, h: V3, r = 0): F => (x, y, z) => { const a = Math.abs(x - c[0]) - h[0] + r, b = Math.abs(y - c[1]) - h[1] + r, d = Math.abs(z - c[2]) - h[2] + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(Math.max(a, b, d), 0) - r }
export const ring = (c: V3, R: number, r: number, ry = r): F => (x, y, z) => { const a = Math.hypot(x - c[0], z - c[2]) - R; return (Math.hypot(a / r, (y - c[1]) / ry) - 1) * Math.min(r, ry) }
export const join = (...f: F[]): F => (x, y, z) => { let d = 1e9; for (const g of f) { const e = g(x, y, z); if (e < d) d = e } return d }
export const blend = (k: number, ...f: F[]): F => (x, y, z) => { let d = f[0]!(x, y, z); for (let i = 1; i < f.length; i++) { const e = f[i]!(x, y, z), h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k * .25 } return d }
export const cut = (a: F, b: F, k = .02): F => (x, y, z) => { const p = a(x, y, z), q = -b(x, y, z), h = Math.max(k - Math.abs(p - q), 0) / k; return Math.max(p, q) + h * h * k * .25 }
export const both = (a: F, b: F, k = .02): F => (x, y, z) => { const p = a(x, y, z), q = b(x, y, z), h = Math.max(k - Math.abs(p - q), 0) / k; return Math.max(p, q) + h * h * k * .25 }
export const puff = (f: F, r: number): F => (x, y, z) => f(x, y, z) - r
/** 옮기고 돌린다 (돌리는 차례 x → y → z) */
export const place = (f: F, p: V3, r: V3 = [0, 0, 0], s = 1): F => { const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], 'ZYX')), new THREE.Vector3(s, s, s)).invert().elements; return (x, y, z) => f(m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!) * s }
export const warp = (f: F, w: (x: number, y: number, z: number) => V3): F => (x, y, z) => { const p = w(x, y, z); return f(p[0], p[1], p[2]) }

export interface Mat { color: number | ((x: number, y: number, z: number, n: V3) => number); shine?: number; glow?: number; line?: number }
export interface Shape { pos: number[]; nor: number[]; col: number[]; par: number[]; idx: number[]; parts: number }
export const shape = (): Shape => ({ pos: [], nor: [], col: [], par: [], idx: [], parts: 0 })
const C = new THREE.Color()
/** 거리 함수 → 곡면 (surface nets). lo~hi 상자 안을 step 간격으로 훑고, 점을 곡면 위로 끌어다 붙인다 */
export function carve(out: Shape, f: F, lo: V3, hi: V3, step: number, m: Mat) {
  const T0 = performance.now(), n = [0, 1, 2].map((i) => Math.ceil((hi[i]! - lo[i]!) / step) + 2), [nx, ny, nz] = n as V3, g = new Float32Array(nx * ny * nz), at = (i: number, j: number, k: number) => (k * ny + j) * nx + i
  const BL = 6, far = BL * step * .87 * 2.2 // 곡면에서 먼 덩어리는 가운데 값 하나로 채운다
  for (let K = 0; K < nz; K += BL) for (let J = 0; J < ny; J += BL) for (let I = 0; I < nx; I += BL) { const h = BL / 2 - 1, mid = f(lo[0] + (I + h) * step, lo[1] + (J + h) * step, lo[2] + (K + h) * step), skip = Math.abs(mid) > far
    for (let k = K; k < Math.min(nz, K + BL); k++) for (let j = J; j < Math.min(ny, J + BL); j++) for (let i = I; i < Math.min(nx, I + BL); i++) g[at(i, j, k)] = skip ? mid : f(lo[0] + (i - .5) * step, lo[1] + (j - .5) * step, lo[2] + (k - .5) * step) }
  const vid = new Int32Array(nx * ny * nz).fill(-1), base0 = out.pos.length / 3, e = step * .35, part = ++out.parts; let c = 0
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0, sx = 0, sy = 0, sz = 0, cnt = 0; const v: number[] = []
    for (let q = 0; q < 8; q++) { const d = g[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]!; v.push(d); if (d < 0) mask |= 1 << q }
    if (mask === 0 || mask === 255) continue
    for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) { if (a & b) continue; const p = v[a]!, q = v[a | b]!; if (p < 0 === q < 0) continue; const t = p / (p - q); sx += (a & 1) + (b === 1 ? t : 0); sy += ((a >> 1) & 1) + (b === 2 ? t : 0); sz += (a >> 2) + (b === 4 ? t : 0); cnt++ }
    let x = lo[0] + (i + sx / cnt - .5) * step, y = lo[1] + (j + sy / cnt - .5) * step, z = lo[2] + (k + sz / cnt - .5) * step, N: V3 = [0, 1, 0]
    for (let r = 0; r < 3; r++) { const gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e), l = Math.hypot(gx, gy, gz) || 1; N = [gx / l, gy / l, gz / l]; if (r < 2) { const d = Math.max(-step, Math.min(step, f(x, y, z))) * .8; x -= N[0] * d; y -= N[1] * d; z -= N[2] * d } }
    vid[at(i, j, k)] = base0 + c++; out.pos.push(x, y, z); out.nor.push(...N); C.setHex(typeof m.color === 'function' ? m.color(x, y, z, N) : m.color); out.col.push(C.r, C.g, C.b); out.par.push(part, m.shine ?? 0, m.glow ?? 0, m.line ?? 1)
  }
  ;((globalThis as never as { __t: number }).__t ??= 0); (globalThis as never as { __t: number }).__t += performance.now() - T0
  const quad = (a: number, b: number, d: number, h: number, flip: boolean) => { if (a < 0 || b < 0 || d < 0 || h < 0) return; if (flip) out.idx.push(a, b, d, a, d, h); else out.idx.push(a, d, b, a, h, d) }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const d = g[at(i, j, k)]! < 0
    if (d !== g[at(i + 1, j, k)]! < 0) quad(vid[at(i, j - 1, k - 1)]!, vid[at(i, j, k - 1)]!, vid[at(i, j, k)]!, vid[at(i, j - 1, k)]!, d)
    if (d !== g[at(i, j + 1, k)]! < 0) quad(vid[at(i - 1, j, k - 1)]!, vid[at(i - 1, j, k)]!, vid[at(i, j, k)]!, vid[at(i, j, k - 1)]!, d)
    if (d !== g[at(i, j, k + 1)]! < 0) quad(vid[at(i - 1, j - 1, k)]!, vid[at(i, j - 1, k)]!, vid[at(i, j, k)]!, vid[at(i - 1, j, k)]!, d) }
}
/** 격자 곡면 (망토 · 잎 · 깃털 · 물결). 앞뒤가 다 보인다 */
export function sheet(out: Shape, nu: number, nv: number, p: (u: number, v: number) => V3, m: Omit<Mat, 'color'> & { color: (u: number, v: number) => number }, nrm?: (u: number, v: number, n: V3) => V3) {
  const b = out.pos.length / 3, part = ++out.parts, e = 1e-3
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, q = p(u, v), a = p(Math.min(1, u + e), v), a0 = p(Math.max(0, u - e), v), c = p(u, Math.min(1, v + e)), c0 = p(u, Math.max(0, v - e)); const ux = a[0] - a0[0], uy = a[1] - a0[1], uz = a[2] - a0[2], vx = c[0] - c0[0], vy = c[1] - c0[1], vz = c[2] - c0[2]; let n: V3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n) || 1; n = [n[0] / l, n[1] / l, n[2] / l]; if (nrm) n = nrm(u, v, n); out.pos.push(...q); out.nor.push(...n); C.setHex(m.color(u, v)); out.col.push(C.r, C.g, C.b); out.par.push(part, m.shine ?? 0, m.glow ?? 0, m.line ?? 1) }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = b + j * (nu + 1) + i; out.idx.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1) }
}
export function geometry(s: Shape): THREE.BufferGeometry { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(s.nor, 3)); g.setAttribute('aCol', new THREE.Float32BufferAttribute(s.col, 3)); g.setAttribute('aPar', new THREE.Float32BufferAttribute(s.par, 4)); g.setIndex(s.idx); return g }
export const lerpHex = (a: number, b: number, k: number) => { k = Math.max(0, Math.min(1, k)); const f = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k); return (f(16) << 16) | (f(8) << 8) | f(0) }
