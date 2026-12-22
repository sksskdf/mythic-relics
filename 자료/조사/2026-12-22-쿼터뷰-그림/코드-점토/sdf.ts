/** 거리 함수로 덩어리를 빚고(부드럽게 이어 붙이기) 매끈한 면으로 뽑는다 */
export type S = { d: (x: number, y: number, z: number) => number; b: number[] }
export type V3 = [number, number, number]
const grow = (b: number[], k: number) => [b[0]! - k, b[1]! - k, b[2]! - k, b[3]! + k, b[4]! + k, b[5]! + k]
const join = (l: number[][]) => [0, 1, 2, 3, 4, 5].map((i) => l.reduce((a, b) => (i < 3 ? Math.min(a, b[i]!) : Math.max(a, b[i]!)), i < 3 ? 1e9 : -1e9))
export const ell = (cx: number, cy: number, cz: number, rx: number, ry = rx, rz = rx): S => ({
  d: rx === ry && ry === rz ? (x, y, z) => Math.sqrt((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) - rx
    : (x, y, z) => { const a = (x - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz, k0 = Math.sqrt(a * a + b * b + c * c), k1 = Math.sqrt((a / rx) ** 2 + (b / ry) ** 2 + (c / rz) ** 2); return k1 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1 },
  b: [cx - rx, cy - ry, cz - rz, cx + rx, cy + ry, cz + rz] })
/** 양 끝 굵기가 다른 둥근 막대 */
export const cap = (a: V3, ra: number, c: V3, rb: number): S => { const [ax, ay, az] = a, vx = c[0] - ax, vy = c[1] - ay, vz = c[2] - az, L = vx * vx + vy * vy + vz * vz || 1e-9
  return { d: (x, y, z) => { const px = x - ax, py = y - ay, pz = z - az; let h = (px * vx + py * vy + pz * vz) / L; h = h < 0 ? 0 : h > 1 ? 1 : h; return Math.sqrt((px - vx * h) ** 2 + (py - vy * h) ** 2 + (pz - vz * h) ** 2) - ra - (rb - ra) * h }, b: join([grow([...a, ...a], ra), grow([...c, ...c], rb)]) } }
export const chain = (p: number[][]): S => { const l = p.slice(1).map((q, i) => cap(p[i]!.slice(0, 3) as V3, p[i]![3]!, q.slice(0, 3) as V3, q[3]!)); return { d: (x, y, z) => { let m = 1e9; for (const s of l) { const v = s.d(x, y, z); if (v < m) m = v } return m }, b: join(l.map((s) => s.b)) } }
export const box = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, r = 0.03): S => ({ d: (x, y, z) => { const a = Math.abs(x - cx) - hx + r, b = Math.abs(y - cy) - hy + r, c = Math.abs(z - cz) - hz + r; return Math.sqrt(Math.max(a, 0) ** 2 + Math.max(b, 0) ** 2 + Math.max(c, 0) ** 2) + Math.min(Math.max(a, b, c), 0) - r }, b: [cx - hx, cy - hy, cz - hz, cx + hx, cy + hy, cz + hz] })
/** 눕힌 고리 (y축 둘레) */
export const tor = (cx: number, cy: number, cz: number, R: number, r: number, sx = 1, sz = 1): S => ({ d: (x, y, z) => { const q = Math.hypot((x - cx) / sx, (z - cz) / sz) - R; return Math.hypot(q, y - cy) - r }, b: [cx - (R + r) * sx, cy - r, cz - (R + r) * sz, cx + (R + r) * sx, cy + r, cz + (R + r) * sz] })
/** 아래가 넓은 둥근 원뿔대 (y축) */
export const cone = (cx: number, y0: number, y1: number, cz: number, r0: number, r1: number, r = 0.04): S => ({ d: (x, y, z) => { const t = Math.max(0, Math.min(1, (y - y0) / (y1 - y0))), q = Math.hypot(x - cx, z - cz) - (r0 + (r1 - r0) * t) + r, h = Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + r, s = Math.cos(Math.atan2(Math.abs(r0 - r1), y1 - y0)); return (Math.hypot(Math.max(q, 0), Math.max(h, 0)) + Math.min(Math.max(q, h), 0) - r) * s }, b: [cx - Math.max(r0, r1), y0, cz - Math.max(r0, r1), cx + Math.max(r0, r1), y1, cz + Math.max(r0, r1)] })
export const smin = (a: number, b: number, k: number) => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
export const U = (k: number, ...l: S[]): S => ({ d: (x, y, z) => { let m = l[0]!.d(x, y, z); for (let i = 1; i < l.length; i++) m = smin(m, l[i]!.d(x, y, z), k); return m }, b: grow(join(l.map((s) => s.b)), k * 0.25) })
export const sub = (k: number, a: S, ...l: S[]): S => ({ d: (x, y, z) => { let m = a.d(x, y, z); for (const s of l) m = -smin(-m, s.d(x, y, z), k); return m }, b: a.b })
export const inter = (k: number, a: S, c: S): S => ({ d: (x, y, z) => -smin(-a.d(x, y, z), -c.d(x, y, z), k), b: [0, 1, 2, 3, 4, 5].map((i) => (i < 3 ? Math.max(a.b[i]!, c.b[i]!) : Math.min(a.b[i]!, c.b[i]!))) })
export const fat = (a: S, k: number): S => ({ d: (x, y, z) => a.d(x, y, z) - k, b: grow(a.b, k) })
export const raw = (d: S['d'], b: number[]): S => ({ d, b })
/** 옮기고 돌린다 (x → y → z 차례로 돌림) */
export const xf = (s: S, p: V3, r: V3 = [0, 0, 0], k = 1): S => {
  const [a, b, c] = r, m = rotM(a, b, c), f = (x: number, y: number, z: number): V3 => [m[0]! * x + m[1]! * y + m[2]! * z, m[3]! * x + m[4]! * y + m[5]! * z, m[6]! * x + m[7]! * y + m[8]! * z]
  const cs: number[][] = []; for (const x of [s.b[0]!, s.b[3]!]) for (const y of [s.b[1]!, s.b[4]!]) for (const z of [s.b[2]!, s.b[5]!]) { const q = f(x, y, z).map((v, i) => v * k + p[i]!); cs.push([...q, ...q]) }
  return { d: (x, y, z) => { const X = (x - p[0]) / k, Y = (y - p[1]) / k, Z = (z - p[2]) / k; return s.d(m[0]! * X + m[3]! * Y + m[6]! * Z, m[1]! * X + m[4]! * Y + m[7]! * Z, m[2]! * X + m[5]! * Y + m[8]! * Z) * k }, b: join(cs) }
}
export const rotM = (a: number, b: number, c: number) => { const [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)]; return [cc! * cb!, cc! * sb! * sa! - sc! * ca!, cc! * sb! * ca! + sc! * sa!, sc! * cb!, sc! * sb! * sa! + cc! * ca!, sc! * sb! * ca! - cc! * sa!, -sb!, cb! * sa!, cb! * ca!] }

// ── 잡음
const hash = (x: number, y: number, z: number, s: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s + 11, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295 }
export const noise3 = (x: number, y: number, z: number, s = 0) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t: number) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z), L = (a: number, b: number, t: number) => a + (b - a) * t
  return L(L(L(hash(X, Y, Z, s), hash(X + 1, Y, Z, s), u), L(hash(X, Y + 1, Z, s), hash(X + 1, Y + 1, Z, s), u), v), L(L(hash(X, Y, Z + 1, s), hash(X + 1, Y, Z + 1, s), u), L(hash(X, Y + 1, Z + 1, s), hash(X + 1, Y + 1, Z + 1, s), u), v), w) }
export const rng = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
/** 손으로 주무른 울퉁불퉁함 */
export const lump = (s: S, amp: number, f: number, seed = 1): S => ({ d: (x, y, z) => { const v = s.d(x, y, z); return v > amp * 6 ? v - amp : v + (noise3(x * f, y * f, z * f, seed) - 0.5) * 2 * amp }, b: grow(s.b, amp) })

// ── 면 뽑기 (surface nets + 거리 함수 위로 되붙이기)
export type Buf = { P: number[]; N: number[]; I: number[] }
export function mesh(s: S, cell: number): Buf {
  const m = cell * 1.6, x0 = s.b[0]! - m, y0 = s.b[1]! - m, z0 = s.b[2]! - m, nx = Math.ceil((s.b[3]! + m - x0) / cell) + 1, ny = Math.ceil((s.b[4]! + m - y0) / cell) + 1, nz = Math.ceil((s.b[5]! + m - z0) / cell) + 1
  const F = new Float32Array(nx * ny * nz).fill(1), id = (i: number, j: number, k: number) => i + nx * (j + ny * k), B = 5
  // 굵은 덩어리로 훑어 면에서 먼 곳은 건너뛴다
  for (let K = 0; K < nz; K += B) for (let J = 0; J < ny; J += B) for (let I = 0; I < nx; I += B) {
    const c = s.d(x0 + (I + B / 2 - 0.5) * cell, y0 + (J + B / 2 - 0.5) * cell, z0 + (K + B / 2 - 0.5) * cell), far = Math.abs(c) > B * cell * 1.35
    for (let k = K; k < Math.min(nz, K + B); k++) for (let j = J; j < Math.min(ny, J + B); j++) for (let i = I; i < Math.min(nx, I + B); i++) F[id(i, j, k)] = far ? c : s.d(x0 + i * cell, y0 + j * cell, z0 + k * cell) }
  const P: number[] = [], N: number[] = [], I: number[] = [], vi = new Int32Array(nx * ny * nz).fill(-1), e = cell * 0.35
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]], f = new Float32Array(8)
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let neg = 0; for (let q = 0; q < 8; q++) { f[q] = F[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]!; if (f[q]! < 0) neg++ }
    if (!neg || neg === 8) continue
    let sx = 0, sy = 0, sz = 0, n = 0
    for (const [a, b] of E) { const u = f[a!]!, v = f[b!]!; if (u < 0 === v < 0) continue; const t = u / (u - v); sx += (a! & 1) + ((b! & 1) - (a! & 1)) * t; sy += ((a! >> 1) & 1) + (((b! >> 1) & 1) - ((a! >> 1) & 1)) * t; sz += (a! >> 2) + ((b! >> 2) - (a! >> 2)) * t; n++ }
    let x = x0 + (i + sx / n) * cell, y = y0 + (j + sy / n) * cell, z = z0 + (k + sz / n) * cell, gx = 0, gy = 1, gz = 0
    for (let it = 0; it < 2; it++) { gx = s.d(x + e, y, z) - s.d(x - e, y, z); gy = s.d(x, y + e, z) - s.d(x, y - e, z); gz = s.d(x, y, z + e) - s.d(x, y, z - e); const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l; if (it) break; const dd = Math.max(-cell * 0.6, Math.min(cell * 0.6, s.d(x, y, z) / Math.max(0.4, l / (2 * e)))); x -= gx * dd; y -= gy * dd; z -= gz * dd }
    vi[id(i, j, k)] = P.length / 3; P.push(x, y, z); N.push(gx, gy, gz)
  }
  const quad = (a: number, b: number, c: number, d: number, fl: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (fl) I.push(a, c, b, a, d, c); else I.push(a, b, c, a, c, d) }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const a = F[id(i, j, k)]! < 0
    if (a !== F[id(i + 1, j, k)]! < 0) quad(vi[id(i, j - 1, k - 1)]!, vi[id(i, j, k - 1)]!, vi[id(i, j, k)]!, vi[id(i, j - 1, k)]!, !a)
    if (a !== F[id(i, j + 1, k)]! < 0) quad(vi[id(i - 1, j, k - 1)]!, vi[id(i - 1, j, k)]!, vi[id(i, j, k)]!, vi[id(i, j, k - 1)]!, !a)
    if (a !== F[id(i, j, k + 1)]! < 0) quad(vi[id(i - 1, j - 1, k)]!, vi[id(i, j - 1, k)]!, vi[id(i, j, k)]!, vi[id(i - 1, j, k)]!, !a) }
  return { P, N, I }
}

// ── 모델 하나 = 색 점토 조각 여럿 + 눌러 붙인 알갱이
export type Col = number | ((x: number, y: number, z: number, nx: number, ny: number, nz: number) => number[])
export type Opt = { trans?: number; glow?: number; gloss?: number; cell?: number; ao?: number }
export const rgb = (h: number) => [16, 8, 0].map((s) => { const v = ((h >> s) & 255) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
export const mixc = (a: number[], b: number[], t: number) => { t = Math.max(0, Math.min(1, t)); return a.map((v, i) => v + (b[i]! - v) * t) }
export type Out = { P: Float32Array; N: Float32Array; C: Float32Array; D: Float32Array; I: Uint32Array }
export class Clay {
  parts: { s: S; c: Col; o: Opt }[] = []; P: number[] = []; N: number[] = []; C: number[] = []; D: number[] = []; I: number[] = []
  constructor(public cell = 0.03, public ground = true) {}
  add(s: S, c: Col, o: Opt = {}) { this.parts.push({ s, c, o }); return this }
  all(x: number, y: number, z: number) { let m = this.ground ? y + 0.02 : 9; for (const p of this.parts) { if ((p.o.ao ?? 1) === 0) continue; const b = p.s.b, dx = Math.max(b[0]! - x, 0, x - b[3]!), dy = Math.max(b[1]! - y, 0, y - b[4]!), dz = Math.max(b[2]! - z, 0, z - b[5]!); if (dx * dx + dy * dy + dz * dz > m * m && m > 0) continue; m = Math.min(m, p.s.d(x, y, z)) } return m }
  occ(x: number, y: number, z: number, nx: number, ny: number, nz: number) { let o = 0, w = 1; for (const h of [0.04, 0.09, 0.17, 0.3]) { const d = this.all(x + nx * h, y + ny * h, z + nz * h); o += w * Math.max(0, h - Math.max(d, -0.05)) / h; w *= 0.72 } return Math.max(0.12, 1 - o * 0.42) }
  occLite(p: V3, v: V3, blobs: number[][]) { let o = 0; for (const h of [0.12, 0.28]) { let m = p[1] + v[1] * h; for (const b of blobs) m = Math.min(m, Math.hypot(p[0] + v[0] * h - b[0]!, p[1] + v[1] * h - b[1]!, p[2] + v[2] * h - b[2]!) - b[3]!); o += Math.max(0, h - Math.max(m, 0)) / h } return Math.max(0.25, 1 - o * 0.42) }
  /** 눌러 붙인 납작한 알갱이. n 바깥쪽, t 끝이 뾰족한 쪽, a 길이 b 너비 h 두께 */
  pel(p: V3, n: V3, t: V3, a: number, b: number, h: number, c: number[], o: Opt & { tip?: number; seg?: number; occ?: number; curl?: number } = {}) {
    const L = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l] }, X = (u: V3, v: V3): V3 => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    n = L(n); const q = t[0] * n[0] + t[1] * n[1] + t[2] * n[2]; t = L([t[0] - n[0] * q, t[1] - n[1] * q, t[2] - n[2] * q]); const u = X(n, t), nu = o.seg ?? 10, nv = 4, b0 = this.P.length / 3, tip = o.tip ?? 0.35, oc = o.occ ?? 1, curl = o.curl ?? 0
    for (let j = 0; j <= nv; j++) { const f = (j / nv) * Math.PI * 0.56, sr = Math.cos(f - Math.PI * 0.06), sh = Math.sin(f - Math.PI * 0.06)
      for (let i = 0; i < nu; i++) { const g = (i / nu) * Math.PI * 2, cx = Math.cos(g) * sr, cy = Math.sin(g) * sr, w = 1 - tip * cx, lift = curl * cx * cx * Math.sign(cx)
        const lx = cx * a, ly = cy * b * w, lz = sh * h + lift * a
        this.P.push(p[0] + t[0] * lx + u[0] * ly + n[0] * lz, p[1] + t[1] * lx + u[1] * ly + n[1] * lz, p[2] + t[2] * lx + u[2] * ly + n[2] * lz)
        const ax = cx / a + (tip * cy * cy) / a, ay = cy / b, az = Math.max(sh, 0.02) / h, m = L([t[0] * ax + u[0] * ay + n[0] * az, t[1] * ax + u[1] * ay + n[1] * az, t[2] * ax + u[2] * ay + n[2] * az]); this.N.push(...m)
        const k = 0.45 + 0.55 * Math.min(1, j / 2 + 0.05), sh2 = 0.86 + 0.14 * k + 0.06 * cx; this.C.push(c[0]! * sh2, c[1]! * sh2, c[2]! * sh2); this.D.push(k * oc, o.trans ?? 0, o.glow ?? 0, o.gloss ?? 0.35)
        if (j < nv) { const A = b0 + j * nu + i, B = b0 + j * nu + ((i + 1) % nu), C = A + nu, D = B + nu; this.I.push(A, B, D, A, D, C) } } }
  }
  out(): Out {
    for (const { s, c, o } of this.parts) { const m = mesh(s, o.cell ?? this.cell), b = this.P.length / 3, flat = typeof c === 'number' ? rgb(c) : null
      for (let i = 0; i < m.P.length; i += 3) { const [x, y, z, a, e, f] = [m.P[i]!, m.P[i + 1]!, m.P[i + 2]!, m.N[i]!, m.N[i + 1]!, m.N[i + 2]!]; this.P.push(x, y, z); this.N.push(a, e, f); this.C.push(...(flat ?? (c as any)(x, y, z, a, e, f))); this.D.push(this.occ(x, y, z, a, e, f), o.trans ?? 0, o.glow ?? 0, o.gloss ?? 0.35) }
      for (const i of m.I) this.I.push(b + i) }
    { const P = this.P, N = this.N, I = this.I; for (let k = 0; k < I.length; k += 3) { const a = I[k]! * 3, b = I[k + 1]! * 3, c = I[k + 2]! * 3, ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!, vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!
      if ((uy * vz - uz * vy) * (N[a]! + N[b]! + N[c]!) + (uz * vx - ux * vz) * (N[a + 1]! + N[b + 1]! + N[c + 1]!) + (ux * vy - uy * vx) * (N[a + 2]! + N[b + 2]! + N[c + 2]!) < 0) { const t = I[k + 1]!; I[k + 1] = I[k + 2]!; I[k + 2] = t } } }
    return { P: new Float32Array(this.P), N: new Float32Array(this.N), C: new Float32Array(this.C), D: new Float32Array(this.D), I: new Uint32Array(this.I) }
  }
}
