import * as THREE from 'three'
import L from '../now/layout.json'
import { bakeAll, jellyMat, NL, place, uni, type Put, type Studio } from './clay'
import { ground } from './ground'
import { noise3, rng } from './sdf'

// ── 게임 지도에서 빌린 자리: 걸을 수 있는 곳 → 매끈한 거리
const rows = (L.mask as string).trim().split('\n'), nr = rows[0]!.length, nd = rows.length, C = 0.5
const D = new Float32Array(nr * nd), at = (i: number, j: number) => D[Math.max(0, Math.min(nd - 1, j)) * nr + Math.max(0, Math.min(nr - 1, i))]!
for (let j = 0; j < nd; j++) for (let i = 0; i < nr; i++) { const w = rows[j]![i] === '.'; let m = 6; for (let b = -12; b <= 12; b++) for (let a = -12; a <= 12; a++) { const r = rows[j + b]?.[i + a]; if (r && (r === '.') !== w) m = Math.min(m, Math.hypot(a, b) * C) } D[j * nr + i] = w ? -m : m }
for (let k = 0; k < 5; k++) { const B = D.slice(), q = (i: number, j: number) => B[Math.max(0, Math.min(nd - 1, j)) * nr + Math.max(0, Math.min(nr - 1, i))]!; for (let j = 0; j < nd; j++) for (let i = 0; i < nr; i++) D[j * nr + i] = (q(i, j) * 4 + (q(i - 1, j) + q(i + 1, j) + q(i, j - 1) + q(i, j + 1)) * 2 + q(i - 1, j - 1) + q(i + 1, j - 1) + q(i - 1, j + 1) + q(i + 1, j + 1)) / 16 }
/** 숲 안쪽으로 들어간 거리 (빈터는 음수) */
/** 휴대폰 그림에서만: 오른쪽 위에 적 무리가 설 빈터를 하나 더 연다 */
let glade = false
const deep = (r: number, d: number) => Math.min(glade ? (Math.hypot((r - 3.0) / 3.1, (d + 8.9) / 5.0) - 1) * 3.4 + (noise3(r * 0.9, 1, d * 0.9, 4) - 0.5) * 0.8 : 9, deep0(r, d), (Math.hypot(r * 0.86, d * 0.93) - 5.1) * 0.9 + (noise3(r * 0.9, 1, d * 0.9, 4) - 0.5) * 0.8)
const deep0 = (r: number, d: number) => { const x = (r + 20) / C, y = (d + 26) / C, i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v + (noise3(r * 0.7, 1, d * 0.7, 4) - 0.5) * 0.7 }
const route = L.route as number[][], road = (r: number, d: number) => { let m = 1e9; for (let i = 1; i < route.length; i++) { const [a, b] = route[i - 1]!, [c, e] = route[i]!, x = c! - a!, y = e! - b!, l = x * x + y * y || 1e-6, t = Math.max(0, Math.min(1, ((r - a!) * x + (d - b!) * y) / l)); m = Math.min(m, Math.hypot(r - a! - x * t, d - b! - y * t)) } return m }
const side = (r: number, d: number) => { let b = 1e9, s = 0; for (const [a, e] of route) { const q = Math.hypot(r - a!, d - e!); if (q < b) { b = q; s = (r - a!) * 0.7 + (d - e!) * 0.72 } } return s } // 음수: 길의 위쪽 숲
export const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const HILL = 0.85
export const height = (r: number, d: number) => { const e = deep(r, d), up = side(r, d) < 0, n = (noise3(r * 0.45, 0, d * 0.45, 9) - 0.5) * 0.16 + (noise3(r * 1.3, 0, d * 1.3, 10) - 0.5) * 0.06; const w = road(r, d) / 1.2; let h = n * (0.35 + 0.65 * ss(0.8, 1.6, w)) - 0.09 * (1 - ss(0.85, 1.12, w)); h *= ss(0.5, 1.6, Math.hypot(r, d)); return h + (up ? HILL * ss(0.35, 0.75, e) + 0.75 * ss(3.4, 4.1, e) : -0.55 * ss(0.8, 2.4, e)) }

// ── 누가 어디에: 주인공 1 · 적 22 · 물결 5 · 탄 3
const FOES0: [string, number, number, number?][] = [
  ['owl', -2.05, -1.65], ['bear', 2.0, -1.55], ['mushroom', -2.3, 0.8], ['snakeB', 2.3, 0.95], ['bearB', -0.3, 3.2], ['snake', 4.3, 2.0], ['snake', -4.3, 1.55],
  ['snakeB', 7.55, -3.95], ['bear', 8.95, -5.0], ['mushroom', 7.2, -2.3], ['owl', 10.3, -5.75], ['bearB', 10.35, -3.95], ['snake', 11.6, -4.85], ['snake', 8.5, -1.05], ['bearB', 9.0, -2.95], ['snakeB', 12.35, -2.85], ['bear', 10.0, -1.55], ['bearB', 11.4, -1.3], ['mushroom', 10.3, 0.0],
  ['owl', 6.85, -0.2], ['owl', 6.3, 2.6], ['owl', -6.35, 5.35]]
const PFOES: typeof FOES0 = FOES0.map((f) => [...f]); ([[6, -4.0, 1.7], [7, 1.2, -10.3], [8, 2.1, -8.7], [9, 1.25, -7.1], [10, 2.8, -10.7], [11, 2.85, -7.3], [12, 4.25, -7.0], [13, 2.3, -5.6], [14, 3.65, -8.9], [15, 3.6, -12.2], [16, 4.2, -10.5], [17, 1.9, -12.2], [18, 3.6, -5.45], [19, 4.15, -3.2], [20, 1.35, 6.9], [21, -3.9, 7.3]] as const).forEach(([i, a, b]) => { PFOES[i]![1] = a; PFOES[i]![2] = b })
const PBULLETS = [[-3.8, 3.85], [-2.35, 5.4], [-3.6, -2.4, 0.5]]
const WAVES0 = [[0.25, -4.15], [3.75, -1.0], [2.45, 3.5], [-2.55, 3.3], [-3.75, -0.95]], BULLETS0 = [[-4.35, 3.7], [-2.9, 5.35], [-4.1, -2.75, 0.5]]
/** 물결에 맞은 적 (번호): 하얗게 달아오르고 뒤로 밀린다 */
const HIT = [0, 3, 6]
const LANTERNS = [[-3.6, -4.6, -0.25], [-7.6, 3.6, 0.35], [8.3, 4.5, 2.8], [5.0, -8.4, 0.2], [-9.4, 9.3, 0.3], [3.1, -14.4, 0], [12.6, 1.9, 3.3], [-2.0, 13.5, 0.2]]
const SHROOMS0 = [[-6.3, -2.6, 0], [1.7, -6.9, 1], [3.7, 6.9, 0], [-9.6, 5.2, 1], [12.2, -8.6, 1], [-3.4, 9.7, 1], [-1.6, -10.6, 0], [2.0, 14.5, 1], [-10.6, -6.0, 1]]

export async function build(st: Studio, cam: THREE.OrthographicCamera, aim: (vh: number, r: number, y: number, d: number) => void, q: URLSearchParams) {
  const trio = q.get('view') === 'trio', phone = q.get('view') === 'phone', FOES = trio ? [] : phone ? PFOES : FOES0, WAVES = trio ? [] : WAVES0, BULLETS = trio ? [] : phone ? PBULLETS : BULLETS0, SHROOMS = phone ? SHROOMS0.map((s) => (s[0] === 1.7 ? [-1.2, -7.4, 1] : s)) : SHROOMS0; glade = phone
  const view = q.get('view') ?? 'fight', A = st.w / st.h, R = rng(12), puts: Put[] = [], V = (r: number, d: number, up = 0) => new THREE.Vector3(r, height(r, d) + up, d)
  const [vh, cr, cy, cd] = ({ fight: [15, 0.9, 0.35, 0.1], close: [6.2, 0.0, 0.55, 0.35], phone: [21.5, 0, 0.35, 0.2], trio: [3.5, 0.07, 0.72, -0.28] } as Record<string, number[]>)[view]!
  aim(vh!, cr!, cy!, cd!); const HR = Math.min(19, (vh! * A) / 2 + 2.5), HD = vh! / 2 / Math.sin(0.6109), D0 = cd! - HD - 2, D1 = cd! + HD + 5
  const inside = (r: number, d: number, m = 0) => Math.abs(r - cr!) < HR + m && d > D0 - m && d < D1 + m
  // 적: 주인공을 보되 얼굴이 보일 만큼은 화면 쪽으로 튼다
  const splashes: Put[] = [], clampYaw = (y: number, m: number) => Math.max(-m, Math.min(m, y))
  FOES.forEach(([k, r, d], i) => { const y = Math.atan2(-r, -d), up = k === 'owl' ? 0.16 + (i % 3) * 0.05 : 0; puts.push({ key: HIT.includes(i) ? k + 'X' : k, p: V(r, d, up + (i > 6 && !up && i % 3 === 0 ? 0.13 : 0)), yaw: clampYaw(y, d > 1.8 ? 0.95 : 0.8) + (R() - 0.5) * 0.85, s: (k.startsWith('bear') ? 1.02 : k === 'owl' ? 0.93 : 1.02) * (0.95 + R() * 0.1), fill: HIT.includes(i) ? 0.95 : 0.24, tilt: HIT.includes(i) ? [-0.34, 0.2] : [0.05 + R() * 0.13, (R() - 0.5) * 0.24] }); if (HIT.includes(i)) splashes.push({ key: 'splash', p: V(r, d, 0.5).add(new THREE.Vector3(0, 0, 0.12)), yaw: i * 1.7, s: 1.25 }) })
  if (trio) for (const [k, r] of [['hero0', -2.0], ['hero', 0], ['hero2', 2.0]] as const) puts.push({ key: k, p: V(r, 0, 0.02), yaw: -0.2, s: 1.24, fill: 0.36, rim: 0.9, tilt: [0.05, -0.05] })
  else puts.push({ key: 'hero', p: V(0, 0, 0.02), yaw: -0.38, s: 1.24, fill: 0.36, rim: 0.9, tilt: [0.05, -0.05] }, { key: 'ring', p: V(0, 0, 0.0), s: 1.14 })
  BULLETS.forEach(([r, d, up = 0]) => puts.push({ key: "bullet", p: V(r!, d!, 0.6 + up), yaw: Math.atan2(-r!, -d!), s: 1.1 }))
  const waves: Put[] = WAVES.map(([r, d], i) => ({ key: 'wave' + (i % 3), p: V(r!, d!, 0.03), yaw: Math.atan2(r!, d!), s: 1.12 }))
  // 가리면 안 되는 것
  const keep = [...(trio ? [[-2, 0, 1.3], [2, 0, 1.3]] : []), [0, 0, 1.2], ...FOES.map((f) => [f[1], f[2], 0.9]), ...WAVES.map((w) => [...w, 1.0]), ...BULLETS.map((b) => [...b, 0.7]), ...LANTERNS.map((l) => [l[0]! + 0.3 * Math.cos(l[2]!), l[1]!, 0.6]), ...SHROOMS.map((l) => [l[0]!, l[1]!, 0.6])] as number[][]
  const free = (r: number, d: number, w: number, h: number) => !keep.some(([a, b, m]) => Math.abs(r - a!) < w + m! * 0.55 && ((d >= b! && d - b! < h * 1.43 + 0.1 + height(r, d) - height(a!, b!)) || (d < b! && b! - d < w + 0.35)))
  const lamps: [THREE.Vector3, number, number, number, number][] = [], halos: [THREE.Vector3, number, number, number][] = []
  for (const [r, d, ly = 0] of LANTERNS) { if (!inside(r!, d!)) continue; const s = 1.05, p = V(r!, d!); puts.push({ key: 'lantern', p, yaw: ly, s, fill: 0.15 }); const b = p.clone().add(new THREE.Vector3(0.55 * Math.cos(ly), 1.18, 0.1 - 0.55 * Math.sin(ly))); lamps.push([b.clone().add(new THREE.Vector3(0.1, 0.1, 0.55)), 0xff9a3c, 5.6, 5.6, 1]); halos.push([b, 0xffa544, 2.3, 0.34]) }
  for (const [r, d, k] of SHROOMS) { if (!inside(r!, d!)) continue; const p = V(r!, d!); puts.push({ key: 'shroom' + k, p, yaw: (R() - 0.5) * 0.6, s: 1.05 }); lamps.push([p.clone().add(new THREE.Vector3(0, 0.75, 0.55)), k ? 0x8a6cff : 0x5c7cff, 2.4, 3.6, 1]); halos.push([p.clone().add(new THREE.Vector3(0, 0.75, 0)), k ? 0x8a6cff : 0x5c7cff, 2.6, 0.16]) }
  for (const w of waves) { lamps.push([w.p.clone().add(new THREE.Vector3(0, 0.6, 0)), 0x24e0c4, 2.0, 3.0, 1]); halos.push([w.p.clone().add(new THREE.Vector3(0, 0.35, 0)), 0x24e0c4, 2.9, 0.13]) }
  for (const [r, d, up = 0] of BULLETS) { const p = V(r!, d!, 0.6 + up); lamps.push([p, 0xff2a80, 1.5, 2.2, 1]); halos.push([p, 0xff2a80, 1.7, 0.34]) }
  lamps.push([new THREE.Vector3(-0.3, 2.4, 1.6), 0xfff2dc, 2.6, 4.2, 0])
  // 나무
  const kinds: Record<string, string[]> = { tree0_18_3_3: ['mint0', 'mint1'], tree3_18_3_3: ['blue0', 'blue1', 'swirl0'], tree2_0_2_2: ['fir0', 'fir1'], tree0_0_2_2: ['dome0', 'dome1'], tree16_0_2_2: ['dome0', 'blue1', 'dome1'], tree18_0_2_2: ['dome1', 'swirl1', 'fir1'] }, tall: Record<string, [number, number]> = { mint: [1.15, 2.7], blue: [1.15, 2.6], fir0: [0.75, 2.6], fir1: [0.75, 2.2], dome: [0.95, 1.5], swir: [0.6, 2.6] }, put: number[][] = []
  for (const [n, r, d] of L.items as [string, number, number][]) { const k = kinds[n]; if (!k || !inside(r, d, 1.5)) continue; const e = deep(r, d), up = side(r, d) < 0; if (e < (up ? 1.25 : 0.7)) continue; const key = k[Math.floor(R() * k.length)]!, [w, h] = tall[key.slice(0, 4)]!, s = 0.88 + R() * 0.26
    if (!free(r, d, w * s, h * s) || put.some(([a, b, m]) => Math.hypot(a! - r, (b! - d) * 0.9) < (m! + w) * 0.62)) continue; put.push([r, d, w]); const v = 0.74 + R() * 0.2, t = Math.max(0.62, 1 - Math.max(0, e - 2) * 0.05); puts.push({ key, p: V(r, d, -0.03), yaw: R() * 6.28, s, tint: [v * t * (0.95 + R() * 0.1), v * t, v * t * (0.96 + R() * 0.08)], tilt: [(R() - 0.5) * 0.08, (R() - 0.5) * 0.08] }) }
  // 벼랑: 위쪽 숲 가장자리를 따라 둥근 바위를 이어 붙인다
  const cl: number[][] = []
  for (let d = D0; d < D1; d += 0.12) for (let r = cr! - HR - 1; r < cr! + HR + 1; r += 0.12) { const e = deep(r, d); if (Math.abs(e - 0.5) > 0.07 || side(r, d) > -0.4 || cl.some(([a, b]) => Math.hypot(a! - r, b! - d) < 1.12)) continue; cl.push([r, d]); const gx = deep(r + 0.3, d) - deep(r - 0.3, d), gz = deep(r, d + 0.3) - deep(r, d - 0.3); if (keep.some(([a, b]) => Math.abs(a! - r) < 0.75 && Math.abs(b! - d) < 0.6)) continue
    puts.push({ key: 'cliff' + Math.floor(R() * 3), p: new THREE.Vector3(r, height(r, d) * 0.35 - 0.28 - R() * 0.12, d), yaw: Math.atan2(gx, gz) + (R() - 0.5) * 0.5, s: 0.84 + R() * 0.32, tint: [0.92 + R() * 0.16, 0.92 + R() * 0.12, 0.95 + R() * 0.1] }) }
  // 덤불 · 고사리 · 바위는 숲 가장자리에, 풀과 꽃은 빈터에 무리 지어
  const near = (r: number, d: number, m: number) => keep.some(([a, b]) => Math.hypot(a! - r, b! - d) < m)
  puts.push({ key: 'stump', p: V(5.0, 4.95), yaw: 0.5, s: 1 }); const area = HR * 2 * (D1 - D0)
  for (let i = 0; i < area * 1.1; i++) { const r = cr! + (R() - 0.5) * 2 * HR, d = D0 + R() * (D1 - D0), e = deep(r, d), w = road(r, d) / 1.2; if (near(r, d, 0.95) || w < 1.15 || Math.hypot(r - 5, d - 4.95) < 1.1) continue; if (e > -1.3 && e < 0.15 ? R() < 0.5 : e > 0.85 && R() < 0.3) { const k = R(); if (!free(r, d, 0.3, 0.4)) continue; puts.push({ key: k < 0.34 ? 'bush0' : k < 0.6 ? 'bush1' : k < 0.86 ? 'fern' : 'rock' + Math.floor(R() * 3), p: V(r, d, -0.02), yaw: R() * 6.28, s: 0.7 + R() * 0.5, tint: [0.85, 0.85, 0.9] }) } }
  for (let i = 0; i < area * 6; i++) { const r = cr! + (R() - 0.5) * 2 * HR, d = D0 + R() * (D1 - D0), w = road(r, d) / 1.2, den = noise3(r * 0.6, 7, d * 0.6, 12), e = deep(r, d); if (e > 0.3 && e < 0.9) continue; if (R() > (den - 0.4) * 2.2 + (Math.abs(w - 1.12) < 0.1 ? 0.35 : 0) || w < 1.03 || Math.hypot(r, d) < 1.5 || keep.some(([a, b]) => Math.abs(a! - r) < 0.62 && d - b! > -0.4 && d - b! < 0.95)) continue
    const f = R(); if (f < 0.13 && e < 0) puts.push({ key: 'flower' + (noise3(r * 0.35, 3, d * 0.35, 5) > 0.5 ? 0 : R() < 0.5 ? 1 : 2), p: V(r, d), yaw: R() * 6.28, s: 0.8 + R() * 0.45, tint: [0.82, 0.82, 0.85] }); else puts.push({ key: 'grass' + (f < 0.45 ? 0 : f < 0.62 ? 1 : 2), p: V(r, d, -0.02), yaw: R() * 6.28, s: 0.62 + R() * 0.5, tint: [0.72, 0.74, 0.8] }) }
  for (let i = 0; i < area * 1.6; i++) { const r = cr! + (R() - 0.5) * 2 * HR, d = D0 + R() * (D1 - D0), w = road(r, d) / 1.2; if (w > 1.14 || (w < 0.92 && R() < 0.9) || Math.hypot(r, d) < 1.2) continue; puts.push({ key: 'pebble', p: V(r, d, -0.03), yaw: R() * 6.28, s: 0.22 + R() * 0.34, tint: [1.0, 0.92, 0.92] }) }
  for (let i = 0; i < area * 0.1; i++) { const r = cr! + (R() - 0.5) * 2 * HR, d = D0 + R() * (D1 - D0); if (keep.some(([a, b]) => Math.abs(a! - r) < 1 && d - b! > -4.5 && d - b! < 1.5) || (Math.abs(r) < 5.4 && Math.abs(d) < 6.4)) continue; puts.push({ key: 'fly', p: V(r, d, 0.6 + R() * 1.8), s: 0.5 + R() * 0.4 }) }

  const { geo, ms } = await bakeAll([...new Set([...puts, ...waves, ...splashes].map((p) => p.key))], Number(q.get('q') ?? 1))
  place(st, geo, puts); place(st, geo, [...waves, ...splashes], jellyMat(), st.fx)
  st.scene.add(ground(height, (r, d) => { const e = deep(r, d), up = side(r, d) < 0; return [road(r, d) / 1.2, noise3(r * 0.5, 2, d * 0.5, 31), up ? ss(0.3, 0.45, e) * (1 - ss(0.68, 0.8, e)) : 0, 1 - 0.42 * ss(0.8, 2.6, e)] }, HR + Math.abs(cr!) + 1, D1 + 1, 0.12, D0 - 1))
  // 빛 번짐 (아주 옅게)
  const hc = document.createElement('canvas'); hc.width = hc.height = 128; { const g = hc.getContext('2d')!, k = g.createRadialGradient(64, 64, 0, 64, 64, 64); for (let i = 0; i <= 8; i++) k.addColorStop(i / 8, `rgba(255,255,255,${((1 - i / 8) ** 2.4).toFixed(3)})`); g.fillStyle = k; g.fillRect(0, 0, 128, 128) } const ht = new THREE.CanvasTexture(hc)
  for (const [p, c, s, k] of halos) { const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ map: ht, color: new THREE.Color(c).multiplyScalar(k), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); m.position.copy(p).addScaledVector(cam.getWorldDirection(new THREE.Vector3()), -0.8); m.quaternion.copy(cam.quaternion); m.renderOrder = 5; st.fx.add(m) }
  { const tc = document.createElement('canvas'); tc.width = 64; tc.height = 128; const g = tc.getContext('2d')!, im = g.createImageData(64, 128); for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) { const t = 1 - y / 127, u = Math.abs(x - 31.5) / 32, w = 0.3 + 0.7 * t, a = Math.max(0, 1 - (u / w) ** 2) ** 1.5 * t ** 1.3 * ss(1, 0.6, t) * 1.5 * (0.62 + 0.38 * Math.sin((1 - t) * 17 + u * u * 5) ** 2), k = (y * 64 + x) * 4; im.data.set([255, 255, 255, a * 255], k) } g.putImageData(im, 0, 0); const tt = new THREE.CanvasTexture(tc)
    for (const [r, d] of WAVES) { const l = Math.hypot(r!, d!), L0 = l - 1.0, geo = new THREE.PlaneGeometry(1.7, L0, 6, 12); geo.rotateX(-Math.PI / 2); geo.rotateY(Math.atan2(-r!, -d!)); const mx = (r! / l) * (1.35 + L0 / 2), mz = (d! / l) * (1.35 + L0 / 2), P = geo.attributes.position!; for (let i = 0; i < P.count; i++) P.setY(i, height(P.getX(i) + mx, P.getZ(i) + mz) + 0.05); const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tt, color: new THREE.Color(0x1fd8bc).multiplyScalar(0.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.position.set(mx, 0, mz); m.renderOrder = -1; st.fx.add(m) } }
  const c = new THREE.Color(); lamps.slice(0, NL).forEach(([p, h, k, r, soft], i) => { uni.uLp.value[i]!.set(p.x, p.y, p.z, r); c.set(h).multiplyScalar(k); uni.uLc.value[i]!.set(c.r, c.g, c.b, soft) }); uni.uNL.value = Math.min(NL, lamps.length)
  const O = st.opt; O.focus = 60; [O.dofA, O.dofB, O.dofR] = view === 'close' ? [2.6, 6, 7] : view === 'phone' ? [8.5, 17, 4] : [7, 13.5, 4.5]; O.bloom = 0.28; O.vig = 0.42
  const ext: [number, number] = [Math.max(HR + 2, HD + 4), 0], draw = () => st.render(cam, ext); st.r.info.autoReset = false; draw(); st.r.info.reset(); draw()
  const info = { calls: st.r.info.render.calls, tris: st.r.info.render.triangles }, gl = st.r.getContext() as WebGL2RenderingContext, x = gl.getExtension('WEBGL_debug_renderer_info')
  const scr = (r: number, d: number) => { const v = V(r, d, 0.4).project(cam); return [Math.round((v.x * 0.5 + 0.5) * st.w), Math.round((0.5 - v.y * 0.5) * st.h)] }, zed = (r: number, d: number) => +(V(r, d, 0.4).applyMatrix4(cam.matrixWorldInverse).z + 60).toFixed(1)
  let time = 0; if (q.has('time')) { const px = new Uint8Array(4), rd = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px) }; for (let i = 0; i < 8; i++) draw(); rd(); const t = performance.now(); for (let i = 0; i < 40; i++) { draw(); rd() } time = +((performance.now() - t) / 40).toFixed(2) }
  return { ...info, gpu: x && gl.getParameter(x.UNMASKED_RENDERER_WEBGL), lamps: lamps.length, puts: puts.length, bakeMax: Math.max(...Object.values(ms)), frameMs: time, hero: scr(0, 0), waves: WAVES.map(([a, b]) => scr(a!, b!)), bullets: BULLETS.map(([a, b]) => scr(a!, b!)), foes: FOES.map(([k, a, b]) => [k, ...scr(a, b)]), foeZ: [Math.min(...FOES.map((f) => zed(f[1], f[2]))), Math.max(...FOES.map((f) => zed(f[1], f[2])))] }
}
