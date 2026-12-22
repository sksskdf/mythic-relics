import { Clay, U, box, cap, chain, cone, ell, fat, inter, lump, mixc, noise3, raw, rgb, rng, sub, tor, xf, type Col, type S, type V3 } from './sdf'

const grad = (a: number, b: number, y0: number, y1: number, n = 0.06): Col => { const A = rgb(a), B = rgb(b); return (x, y, z) => mixc(A, B, (y - y0) / (y1 - y0) + (noise3(x * 5, y * 5, z * 5, 3) - 0.5) * n * 4) }
const sph = (r: () => number): V3 => { const z = r() * 2 - 1, a = r() * 6.2832, s = Math.sqrt(1 - z * z); return [Math.cos(a) * s, z, Math.sin(a) * s] }

// ─────────────────────────── 주인공: 마을에서 막 길을 나선 젊은 사람
const CREAM = 0xffe7a6, SKIN = 0xffc596, GOLD = 0xf2b62c, PANTS = 0x4a74dc, SHOE = 0x7a4a2c, BAG = 0x53372a
/** kind 0 수수한 마을 사람 · 1 주인공 · 2 짧은 망토를 두른 여행자 */
const heroModel = (kind: number) => (q: number) => {
  const c = new Clay(0.018 * q), H = (s: S) => xf(s, [0, 0.98, -0.02], [-0.22, 0, 0.03])
  // 걷는 다리: 화면 왼쪽 발이 앞으로, 오른쪽 발은 뒤꿈치를 든다
  c.add(lump(U(0.04, cap([-0.13, 0.4, 0.02], 0.135, [-0.16, 0.18, 0.13], 0.118), cap([0.13, 0.4, 0], 0.135, [0.165, 0.2, -0.13], 0.118)), 0.005, 8), PANTS)
  c.add(lump(tor(-0.16, 0.135, 0.135, 0.102, 0.026), 0.003, 9), 0x5a82e4); c.add(lump(xf(tor(0, 0, 0, 0.102, 0.026), [0.165, 0.165, -0.14], [0.35, 0, 0]), 0.003, 9), 0x5a82e4)
  c.add(lump(U(0.05, ell(-0.168, 0.05, 0.25, 0.104, 0.062, 0.165), ell(-0.16, 0.055, 0.13, 0.088, 0.06, 0.09)), 0.004, 9), SHOE); c.add(ell(-0.167, 0.018, 0.21, 0.118, 0.03, 0.205), 0x4a2c1e)
  c.add(lump(xf(U(0.05, ell(0, -0.05, 0.1, 0.104, 0.062, 0.165), ell(0, -0.03, -0.02, 0.088, 0.06, 0.09)), [0.17, 0.125, -0.12], [0.42, 0, 0]), 0.004, 9), SHOE)
  // 헐렁한 셔츠: 허리에서 한 번 조이고 허벅지까지 퍼진다
  const hem = raw((x, y, z) => { const a = Math.atan2(x, z), t = Math.max(0, Math.min(1, (0.56 - y) / 0.23)), R = 0.262 + 0.115 * t + 0.014 * Math.sin(a * 7 + 0.6) * t, r = Math.hypot(x, z) - R, h = Math.max(0.355 + 0.012 * Math.sin(a * 3) - y, y - 0.6); return (Math.hypot(Math.max(r + 0.035, 0), Math.max(h + 0.035, 0)) + Math.min(Math.max(r, h) + 0.035, 0) - 0.035) * 0.88 }, [-0.41, 0.26, -0.41, 0.41, 0.62, 0.41])
  const top = U(0.1, ell(0, 0.66, 0, 0.3, 0.21, 0.255), ell(0, 0.79, -0.01, 0.23, 0.1, 0.19)), shirt = sub(0.05, U(0.05, hem, top), tor(0, 0.5, 0, 0.325, 0.045))
  const cloth: Col = (x, y, z, nx, ny) => mixc(rgb(0xf0c67c), rgb(CREAM), 0.62 + ny * 0.4 + (y - 0.5) * 0.7), CO = { trans: 0.25, glow: 0.8, gloss: 0.2 }
  c.add(lump(shirt, 0.006, 7), cloth, CO)
  // 트인 목깃
  c.add(H(ell(0, -0.12, 0.02, 0.15, 0.13, 0.14)), SKIN)
  c.add(lump(chain(smooth([[0, 0.76, 0.262, 0.03], [0.1, 0.835, 0.2, 0.042], [0.2, 0.89, 0.04, 0.045], [0.1, 0.92, -0.16, 0.045], [-0.1, 0.92, -0.16, 0.045], [-0.2, 0.89, 0.04, 0.045], [-0.1, 0.835, 0.2, 0.042], [0, 0.76, 0.262, 0.03]])), 0.003, 9), cloth, CO)
  // 오른팔(화면 오른쪽)은 앞으로 내민 빈손, 왼팔은 걸음에 맞춰 뒤로
  c.add(lump(U(0.05, cap([0.24, 0.74, 0.0], 0.115, [0.46, 0.7, 0.2], 0.105), cap([0.46, 0.7, 0.2], 0.105, [0.56, 0.73, 0.31], 0.1)), 0.006, 8), cloth, CO); c.add(xf(lump(tor(0, 0, 0, 0.076, 0.036), 0.003, 9), [0.575, 0.735, 0.325], [1.05, 0, -0.72]), cloth, CO)
  c.add(lump(U(0.03, cap([0.56, 0.73, 0.31], 0.056, [0.66, 0.765, 0.39], 0.05), xf(U(0.022, ell(0, 0, 0, 0.084, 0.05, 0.09), cap([-0.052, 0.004, 0.05], 0.031, [-0.052, 0.0, 0.158], 0.027), cap([-0.004, 0.008, 0.06], 0.033, [-0.006, 0.0, 0.185], 0.028), cap([0.044, 0.004, 0.055], 0.032, [0.042, -0.006, 0.168], 0.027), cap([0.078, -0.004, 0.03], 0.028, [0.084, -0.014, 0.122], 0.024), cap([-0.06, -0.004, -0.02], 0.033, [-0.125, 0.0, 0.07], 0.027)), [0.722, 0.782, 0.425], [0.04, 1.3, 0.22])), 0.003, 9), SKIN, { trans: 0.35, glow: 0.25, cell: 0.011 * q })
  { const e: V3 = kind === 2 ? [-0.36, 0.58, 0.02] : [-0.44, 0.61, -0.04], w: V3 = kind === 2 ? [-0.37, 0.48, 0.08] : [-0.56, 0.535, 0.02], h = (x: number, y: number, z: number): V3 => [w[0] + x, w[1] + y, w[2] + z]
    c.add(lump(U(0.05, cap([-0.24, 0.74, 0.0], 0.115, e, 0.105), cap(e, 0.105, w, 0.1)), 0.006, 8), cloth, CO); c.add(xf(lump(tor(0, 0, 0, 0.074, 0.036), 0.003, 9), h(-0.01, -0.015, 0), [0, 0, -0.55]), cloth, CO)
    c.add(lump(U(0.03, ell(...h(-0.055, -0.09, 0.01), 0.085, 0.092, 0.085), cap(h(-0.02, -0.08, 0.08), 0.034, h(-0.01, -0.13, 0.11), 0.032)), 0.003, 9), SKIN, { trans: 0.35 }) }
  // 금빛 띠: 이것만 진짜 금이다
  if (kind) {
    const W = (k: number, h: number) => xf(inter(0.015, fat(U(0.05, hem, top), k), box(0, 0.5, 0, 0.5, h, 0.5, 0.01)), [0, 0, 0], [0, 0, 0]); c.add(W(0.01, 0.034), 0xf6b428, { gloss: 2, cell: 0.011 * q }); c.add(W(0.02, 0.011), 0xffdc70, { gloss: 2, cell: 0.013 * q })
    c.add(ell(0.0, 0.5, 0.298, 0.05, 0.046, 0.034), 0xffd458, { gloss: 2, cell: 0.012 * q })
    // 어깨에 비껴 멘 천 가방
    const slab = raw((x, y, z) => Math.abs((y - 0.66) * 0.78 - (x - 0.0) * 0.62) - 0.034, [-0.45, 0.34, -0.45, 0.45, 1.0, 0.45]); c.add(inter(0.02, fat(U(0.05, hem, top), 0.026), slab), 0x40281e)
    const B = (s: S) => xf(s, [-0.31, 0.375, 0.235], [-0.1, -0.45, 0.06]); c.add(B(lump(U(0.05, box(0, -0.02, 0, 0.135, 0.105, 0.065, 0.06), ell(0, -0.05, 0.01, 0.125, 0.085, 0.085)), 0.006, 9)), BAG); c.add(B(lump(box(0, 0.045, 0.028, 0.146, 0.062, 0.068, 0.045), 0.004, 9)), 0x6d4a36); c.add(B(ell(0, 0.0, 0.104, 0.024, 0.024, 0.016)), 0xe8cf9c, { cell: 0.01 * q })
  }
  // 짧은 여행 망토
  if (kind === 2) {
    const cape = raw((x, y, z) => { const a = Math.atan2(x, z), v = Math.max(0, Math.min(1, (0.86 - y) / 0.64)), R = 0.24 + 0.32 * Math.pow(v, 0.55) + 0.05 * v + 0.028 * v * Math.sin(a * 6 + 1.2), r = Math.hypot(x, z), e = Math.max(0.2 + 0.015 * Math.sin(a * 5) - y, y - 0.885, ((a > 0 ? 1.45 : 0.62) + v * 0.1 - Math.abs(a)) * Math.max(r, 0.15)), w = Math.abs(r - R) * 0.82 - 0.036; return (Math.hypot(Math.max(w + 0.028, 0), Math.max(e + 0.028, 0)) + Math.min(Math.max(w, e) + 0.028, 0) - 0.028) * 0.8 }, [-0.72, 0.16, -0.72, 0.72, 0.92, 0.66])
    const green: Col = (x, y, z, nx, ny) => mixc(rgb(0x5a6238), rgb(0x959a5c), 0.4 + ny * 0.5 + (y - 0.5) * 0.4); c.add(lump(cape, 0.005, 7), green, { trans: 0.15 })
    c.add(lump(U(0.05, cap([-0.27, 0.83, 0.1], 0.07, [-0.25, 0.86, -0.12], 0.08), cap([-0.25, 0.86, -0.12], 0.08, [0.25, 0.86, -0.12], 0.08), cap([0.25, 0.86, -0.12], 0.08, [0.27, 0.83, 0.1], 0.07), cap([-0.27, 0.83, 0.1], 0.06, [-0.05, 0.775, 0.27], 0.045), cap([0.27, 0.83, 0.1], 0.06, [0.05, 0.775, 0.27], 0.045)), 0.005, 8), green); c.add(ell(0, 0.765, 0.29, 0.045, 0.045, 0.032), 0x8a5a34, { cell: 0.012 * q })
  }
  // 머리와 얼굴
  const face = U(0.14, ell(0, 0.27, 0, 0.445, 0.41, 0.42), ell(-0.15, 0.1, 0.11, 0.25, 0.2, 0.25), ell(0.15, 0.1, 0.11, 0.25, 0.2, 0.25))
  c.add(H(lump(face, 0.005, 4)), (x, y, z, nx, ny, nz) => { const k = Math.min(1, Math.exp(-(((Math.abs(x) - 0.25) / 0.075) ** 2) - ((y - 1.06) / 0.06) ** 2)) * (z > 0.1 ? 1 : 0); return mixc(rgb(SKIN), rgb(0xec9668), k * 0.6) }, { trans: 0.4, gloss: 0.25, glow: 0.2 })
  for (const s of [-1, 1]) c.add(H(sub(0.03, ell(0.455 * s, 0.17, 0.02, 0.07, 0.1, 0.075), ell(0.5 * s, 0.17, 0.07, 0.035, 0.055, 0.04))), SKIN, { trans: 0.4 })
  for (const s of [-1, 1]) { c.add(H(ell(0.165 * s, 0.165, 0.385, 0.056, 0.076, 0.036)), 0x1c1216, { gloss: 1, cell: 0.011 * q }); c.add(H(ell(0.165 * s - 0.018, 0.196, 0.418, 0.018)), 0xffffff, { gloss: 1, glow: 0.5, cell: 0.007 * q, ao: 0 }); c.add(H(chain(smooth([[0.118 * s, 0.292, 0.408, 0.015], [0.162 * s, 0.298, 0.396, 0.017], [0.21 * s, 0.284, 0.378, 0.013]]))), 0x4a2618, { cell: 0.01 * q }) }
  c.add(H(ell(0, 0.105, 0.405, 0.032, 0.026, 0.026)), 0xeaa87c, { trans: 0.4, cell: 0.012 * q }); c.add(H(chain(smooth([[-0.066, 0.058, 0.372, 0.008], [-0.03, 0.03, 0.385, 0.0105], [0.03, 0.03, 0.385, 0.0105], [0.066, 0.058, 0.372, 0.008]]))), 0x6a2e20, { cell: 0.008 * q })
  // 헝클어진 짧은 머리: 바탕 하나에 굵은 덩어리 다섯
  const hair: Col = (x, y, z, nx, ny) => { const g = noise3(Math.atan2(x - 0.22, z + 0.05) * 6 + 20, y * 2.5, 0, 7); return mixc(rgb(0x34190f), rgb(0x8c5835), Math.max(0, ny) ** 1.5 * (0.45 + 0.5 * Math.max(0, Math.min(1, (g - 0.45) * 3.4))) + 0.05) }
  const T = (p: number[][], k = 0.03) => { const l = smooth(p.map(([x, y, z, w]) => [x! * 0.955, 0.3 + (y! - 0.27) * 0.94, z! * 0.95, Math.max(0.016, w! * 0.74)]), 9); return xf(U(k, chain(l)), [0, 0, 0]) }
  const base = sub(0.05, ell(0, 0.31, -0.03, 0.464, 0.402, 0.442), ell(0, 0.12, 0.5, 0.42, 0.37, 0.42), ell(0, -0.17, 0.07, 0.6, 0.33, 0.42))
  // 가르마는 화면 오른쪽 위. 큰 덩어리는 이마를 가로질러 왼쪽으로 쓸리고, 길이와 방향이 저마다 다르다
  c.add(H(lump(U(0.022, base,
    T([[0.2, 0.62, 0.0, 0.13], [-0.02, 0.64, 0.16, 0.16], [-0.25, 0.5, 0.25, 0.15], [-0.42, 0.33, 0.22, 0.095], [-0.55, 0.23, 0.18, 0.02]]),
    T([[0.2, 0.6, 0.08, 0.12], [0.06, 0.57, 0.27, 0.145], [-0.12, 0.45, 0.36, 0.12], [-0.28, 0.35, 0.39, 0.065], [-0.38, 0.33, 0.38, 0.018]]),
    T([[0.2, 0.58, 0.12, 0.11], [0.16, 0.5, 0.31, 0.115], [0.07, 0.41, 0.4, 0.075], [-0.03, 0.34, 0.45, 0.018]]),
    T([[0.18, 0.6, 0.02, 0.13], [0.34, 0.5, 0.14, 0.135], [0.43, 0.36, 0.2, 0.1], [0.43, 0.22, 0.25, 0.02]]),
    T([[-0.2, 0.5, -0.1, 0.16], [-0.42, 0.42, -0.06, 0.13], [-0.54, 0.3, -0.02, 0.07], [-0.62, 0.27, 0.02, 0.018]]),
    T([[0.12, 0.58, -0.12, 0.17], [-0.06, 0.7, -0.08, 0.14], [-0.22, 0.75, 0.02, 0.08], [-0.33, 0.7, 0.1, 0.018]]),
    T([[0.1, 0.56, -0.15, 0.18], [0.12, 0.72, -0.16, 0.12], [0.05, 0.84, -0.14, 0.065], [-0.05, 0.89, -0.09, 0.018]]),
    T([[0.24, 0.52, -0.1, 0.17], [0.4, 0.56, -0.1, 0.1], [0.51, 0.55, -0.05, 0.05], [0.58, 0.49, 0.0, 0.016]])), 0.009, 6)), hair, { gloss: 0.4, cell: 0.015 * q })
  return c
}
/** 마디를 둥글게 잇는다 */
const smooth = (p: number[][], n = 5) => { const o: number[][] = [], g = (i: number) => p[Math.max(0, Math.min(p.length - 1, i))]!; for (let i = 0; i < p.length - 1; i++) for (let j = 0; j < n; j++) { const t = j / n; o.push([0, 1, 2, 3].map((k) => { const [a, b, c, d] = [g(i - 1)[k]!, g(i)[k]!, g(i + 1)[k]!, g(i + 2)[k]!]; return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3) })) } o.push(p[p.length - 1]!); return o }

// ─────────────────────────── 적
/** 반짝이는 검은 눈과 화난 눈썹 */
const eyes = (c: Clay, q: number, x: number, y: number, z: number, r: number, brow: number, T: (s: S) => S = (s) => s, o: { ball?: number; pupil?: number; tiltB?: number; bw?: number; hurt?: boolean } = {}) => { for (const s of [-1, 1]) {
  if (o.hurt) { const w = r * 1.0, zz = z + r * (o.ball ? 0.55 : 0.45); for (const k of [-1, 1]) c.add(T(cap([(x - w * 0.75) * s, y, zz + r * 0.12], r * 0.24, [(x + w * 0.75) * s, y + k * w * 0.78, zz - r * 0.22], r * 0.24)), 0x120e18, { gloss: 0.8, cell: 0.014 * q }); if (o.ball) c.add(T(ell(x * s, y, z - r * 0.1, r, r, r * 0.6)), 0xfff2dc, { cell: 0.018 * q }); continue }
  if (o.ball) c.add(T(ell(x * s, y, z, r, r, r * 0.6)), o.ball, { gloss: 0.9, cell: 0.016 * q, glow: 0.12 })
  const pr = o.ball ? r * 0.56 : r; c.add(T(ell(x * s * (o.ball ? 0.93 : 1), y - (o.ball ? r * 0.04 : 0), z + (o.ball ? r * 0.42 : 0), pr, pr * 1.15, pr * 0.6)), 0x120e18, { gloss: 1, cell: 0.013 * q })
  c.add(T(ell(x * s - pr * 0.3, y + pr * 0.5, z + (o.ball ? r * 0.42 : 0) + pr * 0.5, pr * 0.32)), 0xffffff, { gloss: 1, glow: 0.5, cell: 0.009 * q, ao: 0 })
  if (brow) { const t = o.tiltB ?? 0.5; c.add(T(cap([(x - r * 0.95) * s, y + r * (1.25 - t), z + r * 0.35], r * 0.3, [(x + r * (o.bw ?? 1)) * s, y + r * (1.25 + t * 0.8), z - r * (o.bw ? -0.1 : 0.15)], r * 0.34)), brow, { cell: 0.016 * q }) } } }

function mushroomFoe(q: number) {
  const c = new Clay(0.022 * q), T = (s: S) => xf(s, [0, 0.57, -0.05], [-0.4, 0, 0.04])
  c.add(lump(U(0.1, cap([0, 0.2, 0], 0.28, [0, 0.6, -0.05], 0.22), ell(0, 0.16, 0, 0.31, 0.16, 0.29)), 0.008, 6), grad(0xf4dfb8, 0xd9b98c, 0.4, 0.0))
  for (const s of [-1, 1]) { c.add(ell(0.16 * s, 0.05, 0.12, 0.12, 0.075, 0.15), 0xb98a5c); c.add(cap([0.26 * s, 0.32, 0.05], 0.065, [0.42 * s, 0.36, 0.16], 0.075), 0xf4dfb8) }
  const top = lump(sub(0.06, U(0.12, ell(0, 0.14, 0, 0.62, 0.42, 0.62), ell(0.02, 0.38, -0.02, 0.3, 0.26, 0.3)), ell(0, -0.2, 0, 0.7, 0.3, 0.7)), 0.012, 4)
  c.add(T(top), (x, y, z, nx, ny) => mixc(rgb(0x3f9a2c), rgb(0x9be23c), (y - 0.55) * 1.6 + ny * 0.25), { trans: 0.5, gloss: 0.6 })
  c.add(T(ell(0, 0.09, 0, 0.5, 0.07, 0.5)), 0xe8cf98)
  for (const [a, h, r] of [[0.4, 0.62, 0.13], [1.5, 0.35, 0.1], [-0.6, 0.3, 0.11], [2.6, 0.55, 0.12], [3.7, 0.25, 0.1], [4.7, 0.6, 0.11], [0.1, 0.12, 0.085], [5.2, 0.1, 0.08], [2.0, 0.08, 0.08], [0.75, 0.25, 0.07], [1.0, 1.4, 0.1]] as const) { const rr = Math.cos(h) * 0.6, y = 0.14 + Math.sin(h) * 0.45; const p: V3 = [Math.sin(a) * rr, y, Math.cos(a) * rr], S0 = inter(0.02, fat(top, 0.028), ell(...p, r)); c.add(T(S0), 0xfff6dc, { cell: 0.018 * q }) }
  eyes(c, q, 0.125, 0.355, 0.225, 0.082, 0x8a5a34)
  c.add(cap([-0.05, 0.235, 0.275], 0.018, [0.05, 0.235, 0.275], 0.018), 0x5a2a28, { cell: 0.012 * q }); return c
}

const snakeFoe = (v: number, hurt = false) => (q: number) => {
  const c = new Clay(0.022 * q), pts: number[][] = [], N = 46, A = 0xf0bc2e, B = 0xc98a18
  for (let i = 0; i <= N; i++) { const t = i / N, a = v ? -0.6 + t * 13.4 : 3.6 - t * 13.4, R = 0.5 - 0.24 * t; pts.push([Math.sin(a) * R, 0.13 + 0.32 * t * t * 0.9 + 0.1 * t, Math.cos(a) * R, 0.035 + 0.105 * Math.min(1, t * 4.5)]) }
  const e = pts[N]!, neck = [e, [e[0]! * 0.6, 0.6, e[2]! * 0.5 - 0.02, 0.14], [0.0, 0.75, -0.06, 0.135], [0, 0.93 - v * 0.03, -0.03 + v * 0.12, 0.125], [0, 1.08 - v * 0.12, 0.06 + v * 0.2, 0.12]]
  const body = U(0.03, chain(pts), chain(neck))
  c.add(lump(body, 0.006, 7), (x, y, z, nx, ny) => { const g = Math.sin(Math.atan2(x, z) * 7 + y * 9); return mixc(rgb(B), rgb(A), 0.45 + ny * 0.6 + g * 0.12) }, { gloss: 0.6 })
  // 꼬리 끝은 위로 말린다
  c.add(chain([[pts[0]![0]!, 0.12, pts[0]![2]!, 0.045], [pts[0]![0]! - 0.12, 0.2, pts[0]![2]! + 0.02, 0.05], [pts[0]![0]! - 0.15, 0.32, pts[0]![2]! + 0.04, 0.045], [pts[0]![0]! - 0.1, 0.42, pts[0]![2]! + 0.04, 0.03]]), 0xe0522e)
  // 등의 무늬: 눌러 붙인 짙은 알
  for (let i = 5; i < N - 2; i += 3) { const p = pts[i]!, o = Math.atan2(p[0]!, p[2]!); const n: V3 = [Math.sin(o) * 0.75, 0.75, Math.cos(o) * 0.75], l = Math.hypot(...n); c.add(ell(p[0]! + (n[0] / l) * p[3]! * 0.93, p[1]! + (n[1] / l) * p[3]! * 0.93, p[2]! + (n[2] / l) * p[3]! * 0.93, 0.062, 0.05, 0.062), 0x9c3d1c, { cell: 0.018 * q }) }
  // 넓은 목덜미와 배
  const T = (s: S) => xf(s, [0, 1.13 - v * 0.13, 0.1 + v * 0.23], [-0.2 + v * 0.08, v * -0.2, v * 0.16])
  c.add(lump(U(0.08, ell(0, 0.84, -0.03 + v * 0.05, 0.29, 0.25, 0.085), ell(0, 1.0 - v * 0.05, v * 0.12, 0.2, 0.14, 0.1)), 0.004, 8), A, { trans: 0.35, gloss: 0.6 })
  for (let i = 0; i < 5; i++) c.add(ell(0, 0.66 + i * 0.085, 0.055 + Math.sin(i * 0.7) * 0.012 + v * i * 0.028, 0.115 - Math.abs(i - 2.5) * 0.014, 0.04, 0.05), 0xfff0b8, { cell: 0.016 * q })
  c.add(T(lump(U(0.09, ell(0, 0, 0.04, 0.215, 0.165, 0.2), ell(0, -0.045, 0.2, 0.165, 0.105, 0.16)), 0.004, 8)), grad(A, 0xffd95a, 1.05, 1.25), { gloss: 0.6 })
  eyes(c, q, 0.13, 0.065, 0.165, 0.078, 0x9c3d1c, T, { bw: 0.25, tiltB: 0.22, hurt })
  for (const s of [-1, 1]) c.add(T(ell(0.05 * s, 0.0, 0.35, 0.013)), 0x5a2a18, { cell: 0.008 * q })
  c.add(T(U(0.012, cap([0, -0.075, 0.33], 0.02, [0, -0.1, 0.45], 0.018), cap([0, -0.1, 0.45], 0.017, [0.05, -0.09, 0.53], 0.012), cap([0, -0.1, 0.45], 0.017, [-0.05, -0.09, 0.53], 0.012))), 0xe8344e, { cell: 0.011 * q }); return c
}

const bearFoe = (v: number) => (q: number) => {
  const c = new Clay(0.024 * q), F = 0xc87a46, F2 = 0xe8a566, CR = 0xffe9c4, T = (s: S) => xf(s, [0, 0.98, 0.04], [-0.24, v * 0.25, v ? -0.16 : 0.04]), fur: Col = (x, y, z, nx, ny) => mixc(rgb(0xa8603a), rgb(F2), 0.45 + ny * 0.4 + (noise3(x * 9, y * 9, z * 9, 2) - 0.5) * 0.25)
  c.add(lump(U(0.12, ell(0, 0.5, 0, 0.44, 0.44, 0.38), ell(0, 0.75, -0.01, 0.34, 0.25, 0.3)), 0.012, 5), fur)
  for (const s of [-1, 1]) { c.add(lump(U(0.06, ell(0.24 * s, 0.13, 0.08, 0.18, 0.15, 0.2), ell(0.25 * s, 0.09, 0.18, 0.16, 0.1, 0.17)), 0.006, 7), F)
    c.add(ell(0.25 * s, 0.11, 0.335, 0.075, 0.055, 0.03), CR, { cell: 0.016 * q })
    const [hx, hy, hz] = v ? (s > 0 ? [0.5, 0.62, 0.42] : [0.6, 1.2, 0.1]) : [0.65, 1.0, 0.17], paw = (p: S) => xf(p, [hx! * s, hy!, hz!], v && s > 0 ? [0.5, 0, 0] : [0, 0, 0])
    c.add(lump(U(0.06, cap([0.33 * s, 0.74, 0.02], 0.15, [hx! * 0.92 * s, hy! - 0.06, hz! - 0.03], 0.135), ell(hx! * s, hy!, hz!, 0.155, 0.16, 0.14)), 0.008, 6), fur)
    c.add(paw(ell(0.005 * s, -0.01, 0.12, 0.075, 0.07, 0.035)), CR, { cell: 0.016 * q })
    for (const k of [-1, 0, 1]) c.add(paw(cap([(0.005 + k * 0.085) * s, 0.1 - Math.abs(k) * 0.03, 0.07], 0.036, [(0.012 + k * 0.095) * s, 0.155 - Math.abs(k) * 0.03, 0.115], 0.022)), 0xf0cf94, { cell: 0.014 * q, gloss: 0.1 })
    c.add(T(U(0.03, ell(0.31 * s, 0.32, -0.03, 0.155, 0.155, 0.09))), F); c.add(T(ell(0.31 * s, 0.32, 0.035, 0.092, 0.092, 0.05)), 0xf0a88a, { cell: 0.018 * q, trans: 0.4 }) }
  c.add(inter(0.03, fat(U(0.12, ell(0, 0.5, 0, 0.44, 0.44, 0.38), ell(0, 0.75, -0.01, 0.34, 0.25, 0.3)), 0.025), ell(0, 0.48, 0.3, 0.29, 0.3, 0.25)), CR)
  c.add(T(lump(U(0.1, ell(0, 0.09, 0, 0.42, 0.34, 0.36), ell(0, 0.0, 0.1, 0.37, 0.24, 0.3)), 0.01, 5)), fur)
  c.add(T(U(0.05, ell(0, -0.035, 0.36, 0.185, 0.135, 0.14))), CR); c.add(T(ell(0, 0.05, 0.47, 0.072, 0.052, 0.05)), 0x2a1418, { gloss: 1, cell: 0.014 * q })
  c.add(T(U(0.01, cap([-0.075, -0.1, 0.475], 0.014, [0, -0.07, 0.5], 0.014), cap([0.075, -0.1, 0.475], 0.014, [0, -0.07, 0.5], 0.014))), 0x4a1c18, { cell: 0.01 * q })
  eyes(c, q, 0.175, 0.135, 0.295, 0.08, 0x6a3218, T); return c
}

const owlFoe = (hurt: boolean) => (q: number) => {
  const c = new Clay(0.022 * q), W = 0xf4ecdc, G = 0xd2c4f6, G2 = 0x927ce0, T = (s: S) => xf(s, [0, 0.86, 0.02], [-0.22, 0, 0])
  c.add(lump(U(0.12, ell(0, 0.48, 0, 0.35, 0.37, 0.31), ell(0, 0.3, 0.02, 0.27, 0.22, 0.25)), 0.007, 6), grad(0xcfc2dc, W, 0.1, 0.6))
  c.add(T(lump(U(0.09, ell(0, 0.08, 0, 0.4, 0.31, 0.33), chain([[-0.22, 0.24, 0, 0.13], [-0.33, 0.45, 0.0, 0.075], [-0.4, 0.57, -0.02, 0.025]]), chain([[0.22, 0.24, 0, 0.13], [0.33, 0.45, 0.0, 0.075], [0.4, 0.57, -0.02, 0.025]])), 0.006, 6)), grad(G, 0xf4eeff, 0.85, 1.3))
  for (const s of [-1, 1]) {
    c.add(T(ell(0.165 * s, 0.06, 0.24, 0.205, 0.205, 0.12)), W); c.add(cap([0.12 * s, 0.07, 0.1], 0.06, [0.13 * s, 0.05, 0.2], 0.055), 0xf09a28)
    for (const k of [-1, 1]) c.add(ell((0.13 + k * 0.055) * s, 0.03, 0.26, 0.036, 0.03, 0.07), 0xf09a28, { cell: 0.014 * q })
    // 날개: 뭉툭한 깃 넷을 부채처럼
    const fl = (s2: S): S => ({ d: (x, y, z) => s2.d(x, y, (z + 0.02) * 2.1) * 0.5, b: [s2.b[0]!, s2.b[1]!, s2.b[2]! / 2.1 - 0.05, s2.b[3]!, s2.b[4]!, s2.b[5]! / 2.1 + 0.05] })
    const wing = ([[0.95, 1.02, 0.115], [0.98, 0.78, 0.12], [0.86, 0.55, 0.115], [0.66, 0.38, 0.1]] as const).map(([x, y, r]) => cap([0.3 * s, 0.66, 0], 0.13, [x * 0.86 * s, y, 0], r))
    wing.forEach((w, i) => c.add(xf(fl(lump(w, 0.005, 6)), [0, 0, -0.02 - i * 0.028], [0, -0.25 * s, 0]), i % 2 ? G2 : G, { trans: 0.3 }))
    c.add(xf(fl(lump(U(0.05, cap([0.28 * s, 0.68, 0.0], 0.15, [0.62 * s, 0.82, 0.0], 0.09), cap([0.28 * s, 0.66, 0.0], 0.15, [0.56 * s, 0.62, 0], 0.09)), 0.005, 7)), [0, 0, 0.05], [0, -0.25 * s, 0]), 0xe4dafa) }
  for (let r = 0; r < 4; r++) for (let k = -2; k <= 2; k++) { const o = (k + (r % 2) * 0.5) * 0.3; if (Math.abs(o) > 0.66) continue; const y = 0.3 + r * 0.095; c.pel([Math.sin(o) * 0.335, y, Math.cos(o) * 0.305], [Math.sin(o), 0.15, Math.cos(o)], [0, -1, 0], 0.075, 0.062, 0.03, rgb(r % 2 ? 0xc9b6e8 : 0xb7a3de), { seg: 12, tip: 0.1 }) }
  eyes(c, q, 0.165, 0.07, 0.335, 0.118, G2, T, { ball: 0xffb21e, tiltB: 0.42, hurt })
  c.add(T(U(0.02, cap([0, 0.0, 0.36], 0.062, [0, -0.11, 0.46], 0.022))), 0xf09a28, { gloss: 0.8, cell: 0.014 * q }); return c
}

// ─────────────────────────── 숲
type Pal = { hi: number; mid: number; lo: number; core: number; bark: number; bark2: number }
const PAL: Record<string, Pal> = {
  mint: { hi: 0x9cc06a, mid: 0x5c9458, lo: 0x35685a, core: 0x28504c, bark: 0x8a6a78, bark2: 0x5c4660 },
  blue: { hi: 0x6aa0e8, mid: 0x3f70c4, lo: 0x2f4c9c, core: 0x263a7c, bark: 0x7c6080, bark2: 0x503f64 },
  plum: { hi: 0x8478c0, mid: 0x5c5098, lo: 0x443c7c, core: 0x342c60, bark: 0x7a5668, bark2: 0x4c3850 },
  teal: { hi: 0x5a9cb8, mid: 0x3a7496, lo: 0x2c547c, core: 0x1c4c64, bark: 0x7c6080, bark2: 0x503f64 },
  navy: { hi: 0x5c84d8, mid: 0x3c58ac, lo: 0x303f88, core: 0x26306c, bark: 0x6c587c, bark2: 0x483a5c } }
function trunk(c: Clay, h: number, r: number, P: Pal, seed: number, bend = 0) { const R = rng(seed), l: S[] = [chain([[0, 0.05, 0, r * 1.25], [bend * 0.4, h * 0.4, 0, r * 0.9], [bend, h, 0, r * 0.8]])]
  for (let i = 0; i < 5; i++) { const a = i * 1.2566 + R() * 0.6, k = r * (1.9 + R() * 0.7); l.push(cap([0, r * 0.9, 0], r * 0.6, [Math.cos(a) * k, 0.02, Math.sin(a) * k], r * 0.34)) }
  c.add(lump(U(r * 0.5, ...l), 0.018, 5, seed), (x, y, z) => { const g = Math.sin(Math.atan2(z, x - bend * (y / h)) * 7 + y * 5 + noise3(x * 4, y * 3, z * 4, 5) * 3); return mixc(rgb(P.bark2), rgb(P.bark), 0.5 + g * 0.45) }, { cell: 0.05 }) }
/** 덩어리들 위에 손으로 떼어 붙인 잎 */
function leaves(c: Clay, blobs: number[][], P: Pal, R: () => number, o: { n: number; a: number; trans: number; y0: number; y1: number; down?: number; keep?: number }) {
  const core = U(0.12, ...blobs.map((b) => ell(b[0]!, b[1]!, b[2]!, b[3]!, b[4] ?? b[3]!, b[3]!))); c.add(lump(core, 0.03, 2.5, 4), P.core, { cell: 0.075, trans: o.trans * 0.4 })
  const [hi, mid, lo] = [rgb(P.hi), rgb(P.mid), rgb(P.lo)]
  for (const b of blobs) { const n = Math.round(o.n * b[3]! * b[3]!); for (let i = 0; i < n; i++) { const y = 1 - ((i + 0.5) / n) * 1.72, a = i * 2.39996 + b[0]! * 9, s = Math.sqrt(Math.max(0, 1 - y * y)), v: V3 = [Math.cos(a) * s, y, Math.sin(a) * s], ry = b[4] ?? b[3]!, p: V3 = [b[0]! + v[0] * b[3]!, b[1]! + v[1] * ry, b[2]! + v[2] * b[3]!]
      if (blobs.some((q) => q !== b && Math.hypot(p[0] - q[0]!, (p[1] - q[1]!) * (q[3]! / (q[4] ?? q[3]!)), p[2] - q[2]!) < q[3]! * 0.93)) continue
      const e = c.occLite(p, v, blobs), h = (p[1] - o.y0) / (o.y1 - o.y0) + v[1] * 0.28 + (R() - 0.5) * 0.3, col = h > 0.55 ? mixc(mid, hi, (h - 0.55) * 1.9) : mixc(lo, mid, h * 1.8), k = o.a * (0.85 + R() * 0.35)
      c.pel(p, [v[0] + (R() - 0.5) * 0.3, v[1] + 0.12, v[2] + (R() - 0.5) * 0.3], [v[0] * 0.3 + (R() - 0.5) * 0.5, -(o.down ?? 1), v[2] * 0.3 + (R() - 0.5) * 0.5], k, k * 0.74, k * 0.34, col, { trans: o.trans, occ: e, seg: 10, tip: 0.3, curl: -0.12 }) } }
}
const cloudTree = (P: Pal, seed: number, h: number, r: number, trans: number) => (q: number) => { const c = new Clay(0.05 * q), R = rng(seed), b: number[][] = [[0, h + r * 0.62, 0, r * 0.72]]; const n = 5 + Math.floor(R() * 2)
  for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832 + R() * 0.5, k = r * (0.5 + R() * 0.14); b.push([Math.cos(a) * r * 0.62, h + r * (0.24 + R() * 0.2), Math.sin(a) * r * 0.62, k]) }
  b.push([(R() - 0.5) * 0.3, h + r * 1.12, (R() - 0.5) * 0.3, r * 0.48]); trunk(c, h + 0.2, 0.17, P, seed, (R() - 0.5) * 0.3); leaves(c, b, P, R, { n: 150, a: 0.17, trans, y0: h, y1: h + r * 1.5 }); return c }
const domeTree = (P: Pal, seed: number, h: number, r: number) => (q: number) => { const c = new Clay(0.05 * q), R = rng(seed); trunk(c, h + 0.15, 0.2, P, seed); const b = [[0, h + 0.2, 0, r, r * 0.62], [r * 0.35, h + 0.38, 0.12, r * 0.55, r * 0.45], [-r * 0.38, h + 0.32, -0.1, r * 0.55, r * 0.42]]
  leaves(c, b, P, R, { n: 95, a: 0.205, trans: 0.3, y0: h - 0.1, y1: h + r * 0.85, down: 1.4 }); return c }
const firTree = (P: Pal, seed: number, h: number) => (q: number) => { const c = new Clay(0.05 * q), R = rng(seed); trunk(c, 0.6, 0.15, P, seed); c.add(cone(0, 0.42, h * 0.97, 0, 0.62, 0.05), P.core, { cell: 0.07 })
  const T = 6, [hi, mid, lo] = [rgb(P.hi), rgb(P.mid), rgb(P.lo)]; for (let t = 0; t < T; t++) { const f = t / (T - 0.4), y = 0.55 + (h - 0.6) * f, r = 0.8 * (1 - f) ** 0.85 + 0.06, n = Math.max(5, Math.round(15 * (1 - f) + 3))
    for (let i = 0; i < n; i++) { const a = ((i + (t % 2) * 0.5) / n) * 6.2832 + (R() - 0.5) * 0.12, v: V3 = [Math.cos(a), 0.62, Math.sin(a)], k = (0.25 + 0.12 * (1 - f)) * (0.92 + R() * 0.16); c.pel([Math.cos(a) * r * 0.82, y + 0.05, Math.sin(a) * r * 0.82], v, [Math.cos(a) * 0.8, -0.8, Math.sin(a) * 0.8], k, k * 0.52, k * 0.27, mixc(mixc(lo, mid, f * 1.3), hi, f * 0.5 + R() * 0.22), { trans: 0.3, occ: 0.72 + 0.28 * f, seg: 10, tip: 0.42, curl: 0.16 }) } }
  c.add(chain([[0, h - 0.2, 0, 0.13], [0.02, h + 0.02, 0, 0.075], [0.06, h + 0.16, 0, 0.03]]), P.hi, { trans: 0.3 }); return c }
/** 점토 가래를 돌돌 말아 올린 나무 */
const swirlTree = (P: Pal, seed: number, h: number, r: number) => (q: number) => { const c = new Clay(0.045 * q), pts: number[][] = [], N = 74, turns = 5.2; trunk(c, 0.75, 0.16, P, seed)
  for (let i = 0; i <= N; i++) { const t = i / N, a = t * turns * 6.2832 + seed, R = r * Math.sin(Math.PI * (0.2 + 0.8 * t)) ** 0.8 * (1 - t * 0.55); pts.push([Math.cos(a) * R, 0.72 + (h - 0.8) * t, Math.sin(a) * R, 0.055 + 0.155 * Math.sin(Math.PI * Math.min(1, 0.12 + 0.86 * t)) ** 0.7]) }
  pts.push([0.03, h + 0.12, 0.02, 0.025]); c.add(cone(0, 0.7, h - 0.2, 0, r * 0.8, 0.1), P.core, { cell: 0.08 }); c.add(lump(chain(pts), 0.012, 5, seed), (x, y, z, nx, ny) => mixc(mixc(rgb(P.lo), rgb(P.mid), (y - 0.6) / h * 1.6), rgb(P.hi), ny * 0.55 + (y / h - 0.6) * 0.5), { trans: 0.35, gloss: 0.55 }); return c }

const shroomCluster = (v: number) => (q: number) => { const c = new Clay(0.026 * q), R = rng(31 + v), kinds = [[[-0.34, 0.12, 0.62, 0.26, 1], [0.1, -0.08, 1.05, 0.4, 0], [0.48, 0.16, 0.45, 0.2, 1], [-0.08, 0.36, 0.26, 0.13, 0]], [[-0.2, -0.05, 0.9, 0.36, 1], [0.3, 0.08, 0.6, 0.27, 0], [0.02, 0.38, 0.32, 0.16, 0], [-0.52, 0.2, 0.36, 0.16, 1]]][v]!
  for (const [x, z, h, r, k] of kinds as number[][]) { const [hi, lo, st] = k! ? [0xd0a8ff, 0x7c48ec, 0xd0c0ec] : [0xa8c0ff, 0x3c5cf0, 0xb8c4ec], lx = (R() - 0.5) * 0.16
    c.add(lump(chain([[x!, 0, z!, r! * 0.34], [x! + lx * 0.3, h! * 0.5, z!, r! * 0.24], [x! + lx, h! * 0.95, z!, r! * 0.27]]), 0.006, 8), grad(st, hi, 0, h!), { glow: 0.12, trans: 0.6 })
    const top = lump(sub(r! * 0.12, U(r! * 0.3, ell(x! + lx, h!, z!, r! * 0.8, r! * 1.05, r! * 0.8), ell(x! + lx, h! - r! * 0.28, z!, r! * 0.98, r! * 0.3, r! * 0.98), ell(x! + lx * 1.3, h! + r! * 0.95, z!, r! * 0.24, r! * 0.42, r! * 0.24)), ell(x! + lx, h! - r! * 0.78, z!, r! * 1.05, r! * 0.55, r! * 1.05)), 0.008, 6)
    c.add(top, (X, Y, Z, nx, ny) => mixc(rgb(hi), rgb(lo), (Y - h! + r! * 0.3) / r! * 0.9), { glow: 0.62, trans: 0.9, gloss: 0.4 }) }
  return c }
function lantern(q: number) { const c = new Clay(0.026 * q), W: Col = (x, y, z) => mixc(rgb(0x6e4630), rgb(0xa87248), 0.5 + Math.sin(y * 26 + noise3(x * 7, y * 3, z * 7, 2) * 7) * 0.3)
  c.add(lump(U(0.05, chain([[0, 0, 0, 0.115], [0.02, 0.8, 0, 0.085], [-0.02, 1.62, 0, 0.08]]), cap([-0.2, 1.5, 0], 0.055, [0.62, 1.62, 0], 0.052), cap([0, 1.22, 0], 0.045, [0.3, 1.56, 0], 0.045)), 0.012, 6), W)
  for (let i = 0; i < 6; i++) { const a = i * 1.05; c.add(lump(ell(Math.cos(a) * 0.17, 0.06, Math.sin(a) * 0.17, 0.1, 0.085, 0.1), 0.012, 9, i), i % 2 ? 0x8a88a8 : 0x74749a) }
  c.add(cap([0.52, 1.58, 0], 0.02, [0.52, 1.42, 0], 0.02), 0x4a3440)
  c.add(cone(0.52, 1.3, 1.44, 0, 0.22, 0.06, 0.03), 0x7a4a34); c.add(ell(0.52, 1.13, 0, 0.165, 0.19, 0.165), (x, y) => mixc(rgb(0xffb030), rgb(0xfff0a8), 1 - Math.abs(y - 1.1) * 4), { glow: 2.3, trans: 1, ao: 0 })
  for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.78; c.add(chain([[0.52 + Math.cos(a) * 0.17, 1.31, Math.sin(a) * 0.17, 0.02], [0.52 + Math.cos(a) * 0.19, 1.12, Math.sin(a) * 0.19, 0.02], [0.52 + Math.cos(a) * 0.14, 0.95, Math.sin(a) * 0.14, 0.02]]), 0x5a3a34, { cell: 0.018 * q }) }
  c.add(cone(0.52, 0.88, 0.96, 0, 0.13, 0.17, 0.03), 0x7a4a34); return c }
function stump(q: number) { const c = new Clay(0.035 * q), l: S[] = [cone(0, 0, 0.62, 0, 0.62, 0.52, 0.08)], R = rng(5); for (let i = 0; i < 7; i++) { const a = i * 0.9 + R() * 0.3; l.push(cap([Math.cos(a) * 0.42, 0.25, Math.sin(a) * 0.42], 0.15, [Math.cos(a) * 0.95, 0.03, Math.sin(a) * 0.95], 0.075)) }
  c.add(lump(U(0.12, ...l), 0.02, 4), (x, y, z) => mixc(rgb(0x54405c), rgb(0x8c6a70), 0.5 + Math.sin(Math.atan2(z, x) * 16 + y * 3) * 0.4)); const pts: number[][] = []; for (let i = 0; i <= 90; i++) { const t = i / 90, a = t * 26; pts.push([Math.cos(a) * 0.47 * t, 0.63, Math.sin(a) * 0.47 * t, 0.047]) }
  c.add(chain(pts), (x, y, z) => mixc(rgb(0xd8a878), rgb(0xf0cc98), 0.5 + 0.5 * Math.sin(Math.hypot(x, z) * 60)), { cell: 0.024 * q }); for (const [x, z, r] of [[0.62, 0.36, 0.12], [0.76, 0.2, 0.09]] as const) { c.add(cap([x, 0.05, z], 0.03, [x, 0.22, z], 0.03), 0xd4dcf8, { glow: 0.3 }); c.add(sub(0.02, ell(x, 0.22, z, r, r * 0.8, r), ell(x, 0.1, z, r * 1.3, r * 0.8, r * 1.3)), 0x7a90ff, { glow: 0.8, trans: 0.8 }) } return c }
const rock = (v: number, big = false) => (q: number) => { const c = new Clay((big ? 0.06 : 0.035) * q), R = rng(60 + v * 7), l: S[] = []; const n = big ? 3 : 2 + (v % 2), W = big ? 0.62 : 0.3
  if (big) { const T = [[0.8, 0.62, 0.0], [0.62, 0.8, -0.12], [0.9, 0.52, 0.1]][v % 3]!; l.push(xf(box(0, 0, 0, T[0]!, T[1]!, 0.42, 0.3), [T[2]!, 0.42, -0.05], [0.08, 0.12 * (v - 4), 0.06 * (v - 4)]), xf(box(0, 0, 0, 0.42, 0.4, 0.36, 0.24), [0.62, 0.2, 0.12], [0.1, 0.4, -0.16]), xf(ell(0, 0, 0, 0.34, 0.3, 0.3), [-0.62, 0.1, 0.24], [0, 0, 0.3]), ell(0.05, 0.02, 0.42, 0.3, 0.2, 0.22)) }
  else for (let i = 0; i < n; i++) l.push(xf(ell(0, 0, 0, W * (0.8 + R() * 0.35), W * (0.62 + R() * 0.2), W * (0.72 + R() * 0.2)), [(i - (n - 1) / 2) * W * 0.95, W * 0.32 - i * 0.04, (R() - 0.5) * W * 0.4], [(R() - 0.5) * 0.4, R(), (R() - 0.5) * 0.4]))
  c.add(lump(U(W * 0.1, ...l), big ? 0.075 : 0.02, big ? 2.6 : 5, v), (x, y, z, nx, ny) => { const s = Math.sin(y * 9 + noise3(x * 2, y * 2, z * 2, v) * 4) * 0.12; return mixc(rgb(0x484e78), rgb(0x9098b8), 0.26 + ny * 0.5 + y * 0.12 + s) })
  if (big) for (let i = 0; i < 46; i++) { const a = R() * 6.28, k = Math.sqrt(R()), x = Math.cos(a) * k * W * 1.25, z = Math.sin(a) * k * W * 0.6; let y = 1.6; while (y > 0 && l.every((s) => s.d(x, y, z) > 0)) y -= 0.02; if (y < 0.5) continue; const g = 0.09 + R() * 0.07; c.pel([x, y, z], [x * 0.3, 1, z * 0.3], [x + 0.01, -0.3, z + 0.02], g * 1.2, g, g * 0.42, mixc(rgb(0x3c6c60), rgb(0x6c9c6c), R()), { trans: 0.3, tip: 0.1 }) } return c }
const pebble = (q: number) => { const c = new Clay(0.05 * q); c.add(lump(ell(0, 0.1, 0, 0.3, 0.2, 0.24), 0.03, 4), 0x9c8c98); return c }
const grass = (v: number) => (q: number) => { const c = new Clay(0.042 * q), R = rng(80 + v), n = [5, 6, 4][v]!, hh = [0.3, 0.42, 0.22][v]!, [lo, hi] = [[0x24607a, 0x5c9c9c], [0x28588c, 0x66aede], [0x2c6a6c, 0x7cac84]][v]!
  for (let i = 0; i < n; i++) { const a = (i / n) * 6.28 + R() * 0.7, k = 0.1 + R() * 0.12, h = hh * (0.65 + R() * 0.5); c.add(chain([[Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05, 0.062], [Math.cos(a) * (0.06 + k * 0.4), h * 0.6, Math.sin(a) * (0.06 + k * 0.4), 0.054], [Math.cos(a) * (0.08 + k * 1.2), h, Math.sin(a) * (0.08 + k * 1.2), 0.03]]), grad(lo, hi, 0, hh), { trans: 0.5 }) } return c }
const flower = (v: number) => (q: number) => { const c = new Clay(0.022 * q), [p1, p2] = [[0xffffff, 0xffc93a], [0x9ad4ff, 0xfff2b0], [0xffd27a, 0xd8682a]][v]!, R = rng(90 + v)
  for (const [x, z, h, s] of v === 1 ? [[0, 0, 0.38, 1], [0.2, 0.1, 0.26, 0.8]] : [[0, 0, 0.3, 1], [-0.17, 0.12, 0.2, 0.8], [0.15, 0.15, 0.17, 0.72]]) { c.add(chain([[x! * 0.6, 0, z! * 0.6, 0.022], [x!, h!, z!, 0.018]]), 0x3c9a80); for (let i = 0; i < 5; i++) { const a = i * 1.2566 + x! * 5; c.pel([x! + Math.cos(a) * 0.065 * s!, h! + 0.01, z! + 0.02 + Math.sin(a) * 0.065 * s!], [Math.cos(a) * -0.3, 1, Math.sin(a) * -0.3 + 0.3], [Math.cos(a), 0, Math.sin(a)], 0.062 * s!, 0.052 * s!, 0.028, rgb(p1!), { trans: 0.6, seg: 10, tip: -0.15, glow: 0.06 }) } c.add(ell(x!, h! + 0.025, z! + 0.02, 0.036 * s!), p2!, { cell: 0.013 * q, glow: 0.1 }) }
  for (let i = 0; i < 3; i++) { const a = R() * 6.28; c.pel([Math.cos(a) * 0.1, 0.03, Math.sin(a) * 0.1], [0, 1, 0], [Math.cos(a), 0.2, Math.sin(a)], 0.1, 0.05, 0.03, rgb(0x2f8a74), { trans: 0.4 }) } return c }
const bush = (P: Pal, seed: number) => (q: number) => { const c = new Clay(0.05 * q); leaves(c, [[0, 0.2, 0, 0.36, 0.32], [0.3, 0.14, 0.08, 0.25], [-0.28, 0.15, 0.05, 0.27]], P, rng(seed), { n: 330, a: 0.105, trans: 0.35, y0: 0, y1: 0.55 }); return c }
const fern = (q: number) => { const c = new Clay(0.04 * q), R = rng(7); for (let i = 0; i < 7; i++) { const a = i * 0.9 + R() * 0.3, L = 0.5 + R() * 0.16, at = (t: number) => [Math.cos(a) * t * L, 0.04 + Math.sin(t * 2.5) * 0.27, Math.sin(a) * t * L, 0.034 - 0.016 * t]; c.add(chain([0, 0.33, 0.66, 1].map(at)), 0x2c5850)
  for (let k = 0; k < 6; k++) { const t = (k + 1) / 6.4, p = at(t), w = 0.15 * (1.2 - t); for (const s of [-1, 1]) c.pel([p[0]! - Math.sin(a) * s * w * 0.6, p[1]! + 0.01, p[2]! + Math.cos(a) * s * w * 0.6], [Math.cos(a) * 0.4 * t, 1, Math.sin(a) * 0.4 * t], [-Math.sin(a) * s + Math.cos(a) * 0.6, -0.2, Math.cos(a) * s + Math.sin(a) * 0.6], w, w * 0.62, 0.035, mixc(rgb(0x2c6058), rgb(0x6c9c74), t * 0.8 + 0.1), { trans: 0.5, seg: 10, occ: 0.5 + t * 0.5 }) } } return c }

// ─────────────────────────── 빛 물결: 앞으로 밀려가는 통통한 파도 한 조각 (+z 로 나아간다)
const waveModel = (v: number) => (q: number) => { const c = new Clay(0.019 * q, false), R = rng(200 + v), pts: number[][] = [], N = 56
  for (let i = 0; i <= N; i++) { const u = (i / N) * 2 - 1, a = u * 1.32, k = Math.sqrt(1 - u * u * 0.995); pts.push([Math.sin(a) * 0.92, 0.1 + 0.2 * k, Math.cos(a) * 0.92 - 0.62, 0.012 + 0.215 * k ** 1.25]) }
  const crest = pts.map(([x, y, z, r]) => [x! * 1.02, y! + r! * 1.15, z! + r! * 0.35, r! * 0.52])
  c.add(lump(U(0.12, chain(pts), chain(crest)), 0.007, 3, v), (x, y) => mixc(rgb(0x0cae9c), rgb(0x5cf6dc), y * 1.5), { glow: 1, trans: 1 })
  for (let i = 0; i < 5; i++) { const a = (R() - 0.5) * 1.9, d = 0.35 + R() * 0.3; c.add(ell(Math.sin(a) * d, 0.1 + R() * 0.35, Math.cos(a) * d - 0.75, 0.035 + R() * 0.045), 0x5cf6dc, { glow: 1, cell: 0.018 * q, ao: 0 }) } return c }
const bulletModel = (q: number) => { const c = new Clay(0.022 * q, false); c.add(lump(ell(0, 0, 0, 0.27), 0.012, 5), (x, y, z, nx, ny) => mixc(rgb(0xe40c62), rgb(0xff5ca4), ny * 0.7 + 0.1), { glow: 0.72, trans: 1, gloss: 1 }); c.add(ell(-0.08, 0.14, 0.17, 0.07, 0.055, 0.05), 0xffffff, { glow: 1.6, ao: 0 })
  for (let i = 0; i < 16; i++) { const y = 1 - ((i + 0.5) / 16) * 2, a = i * 2.39996, r = Math.sqrt(1 - y * y), u = [Math.cos(a) * r, y, Math.sin(a) * r]; if (u[2]! < -0.6) continue; c.add(cap([u[0]! * 0.24, u[1]! * 0.24, u[2]! * 0.24], 0.07, [u[0]! * 0.385, u[1]! * 0.385, u[2]! * 0.385], 0.018), 0xff86ba, { glow: 0.85, ao: 0, cell: 0.018 * q }) }
  c.add(lump(U(0.05, chain([[0, 0, -0.1, 0.2], [0, 0.02, -0.4, 0.13], [0, 0, -0.7, 0.07], [0, 0.02, -0.98, 0.015]])), 0.01, 6), (x, y, z) => mixc(rgb(0xe40c62), rgb(0x9a1a9c), (-z - 0.2) * 1.4), { glow: 0.7, ao: 0 }); return c }
/** 맞은 자리에서 튀는 젤리 방울 */
const splashModel = (q: number) => { const c = new Clay(0.024 * q, false), R = rng(44); for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.2832 + R() * 0.3, e = 0.15 + R() * 1.0, k = 0.3 + R() * 0.12, L = 0.2 + R() * 0.22, u: V3 = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]; c.add(cap([u[0] * k, u[1] * k, u[2] * k], 0.016, [u[0] * (k + L), u[1] * (k + L), u[2] * (k + L)], 0.05 + R() * 0.03), i % 3 ? 0x7cfae4 : 0xf4fffc, { glow: 1, ao: 0 }); if (i % 2) c.add(ell(u[0] * (k + L + 0.16), u[1] * (k + L + 0.14), u[2] * (k + L + 0.16), 0.035), 0xc8fff2, { glow: 1, ao: 0 }) } return c }
const ringModel = (q: number) => { const c = new Clay(0.02 * q, false); c.add(lump(tor(0, 0.035, 0, 0.86, 0.036), 0.006, 6), 0xfff0a8, { glow: 1.3 }); c.add(tor(0, 0.025, 0, 0.98, 0.016), 0xffd98a, { glow: 0.8, ao: 0 }); for (let i = 0; i < 12; i++) { const a = i * 0.5236; c.add(ell(Math.cos(a) * 0.98, 0.035, Math.sin(a) * 0.98, 0.038), 0xfff4c8, { glow: 1.0, ao: 0 }) } return c }
const fly = () => { const c = new Clay(0.02, false); c.add(ell(0, 0, 0, 0.05), 0xfff0a0, { glow: 2.4 }); return c }

export const MODELS: Record<string, (q: number) => Clay> = {
  hero: heroModel(1), hero0: heroModel(0), hero2: heroModel(2), mushroom: mushroomFoe, snake: snakeFoe(0), snakeB: snakeFoe(1), bear: bearFoe(0), bearB: bearFoe(1), owl: owlFoe(false), owlX: owlFoe(true), snakeX: snakeFoe(0, true), snakeBX: snakeFoe(1, true), splash: splashModel,
  mint0: cloudTree(PAL.mint!, 1, 0.95, 1.0, 0.75), mint1: cloudTree(PAL.mint!, 2, 1.15, 0.9, 0.75), blue0: cloudTree(PAL.blue!, 3, 0.95, 1.05, 0.35), blue1: cloudTree(PAL.blue!, 4, 0.8, 0.95, 0.35),
  dome0: domeTree(PAL.navy!, 5, 0.6, 0.95), dome1: domeTree(PAL.teal!, 6, 0.75, 0.85), fir0: firTree(PAL.plum!, 7, 2.35), fir1: firTree(PAL.plum!, 8, 1.95), swirl0: swirlTree(PAL.teal!, 1, 2.5, 0.62), swirl1: swirlTree(PAL.plum!, 2, 2.1, 0.58),
  shroom0: shroomCluster(0), shroom1: shroomCluster(1), lantern, stump, rock0: rock(0), rock1: rock(1), rock2: rock(2), cliff0: rock(3, true), cliff1: rock(4, true), cliff2: rock(5, true),
  pebble, grass0: grass(0), grass1: grass(1), grass2: grass(2), flower0: flower(0), flower1: flower(1), flower2: flower(2), bush0: bush(PAL.teal!, 3), bush1: bush(PAL.blue!, 4), fern,
  wave0: waveModel(0), wave1: waveModel(1), wave2: waveModel(2), bullet: bulletModel, ring: ringModel, fly }
