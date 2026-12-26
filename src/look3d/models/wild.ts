import { ball, clamp, Clay, GRAIN, lerp, lumpy, mix, noise, rgb, rng, smoothstep, type Solid, type V3 } from './clay'
import { body, bundle, CORD, goatMask, HAIR, trollMask, VOID, wolfMask, type HairKind } from './straw'

/** 싸움에 나오는 것 가운데 짚탈 넷이 아닌 것: 유물을 삼킨 정예, 몸을 낮춘 늑대, 잎 탈, 성소 */

const TURN = Math.PI * 2

// ===== 정예: 유물을 삼켜 배가 부른 큰 짚탈 =====
/** 삼킨 유물이 빛나는 자리 (모델 안의 미터) */
export const CHEST: V3 = [0, 1.3, 0.62]

export function elite(kind: 'goat' | 'troll'): Clay {
  const C = new Clay(0.05)
  const moss = kind === 'troll'
  const hair: HairKind = moss ? 'moss' : 'straw'
  const big = moss ? 1.12 : 1
  const count = moss ? [15, 13, 11, 8] : [17, 15, 13, 11]
  const [r0, r1, r2] = [0.66 * big, 0.66 * big, 0.5 * big]
  body(C, { seed: 1, hair, width: moss ? 0.52 : 0.46, layers: [[count[0]!, 0.86, r0, 0.92], [count[1]!, 1.34, r1, 0.66], [count[2]!, 1.76, r2, 0.58], [count[3]!, 2.04, 0.28, 0.46]], gap: 0.62 })
  // 속: 둘레는 어둡고 가운데만 금빛으로 달아올랐다. 짚 사이로도 샌다
  C.beginCore()
  C.add(
    lumpy(ball(0, 1.12, -0.02, 0.56 * big, 0.8, 0.54 * big), 0.05, 4, 3),
    (x, y, z) => {
      const f = smoothstep(0.52, 0.12, Math.hypot(x * 1.15, (y - 1.2) * 0.95)) * smoothstep(0, 0.35, z)
      const n = noise(x * 6, y * 6, z * 6, 5)
      return mix(VOID, mix(rgb(0xc25a10), rgb(0xffd060), smoothstep(0.35, 1, f * (0.7 + n * 0.6))), f * 1.5 * (0.55 + 0.6 * n))
    },
    { glow: 1.5, gloss: 0, cell: 0.07 },
  )
  // 벌어진 자리 아래로 늘어진 짧은 다발과, 빛을 가로지르는 검은 짚 몇 가닥
  const R = rng(7)
  for (let i = 0; i < 6; i++) {
    const a = (i / 5 - 0.5) * 1.15
    const [s, c, r] = [Math.sin(a), Math.cos(a), 0.62 * big]
    bundle(C, [[s * r * 0.8, 0.86 + Math.abs(a) * 0.1, c * r * 0.86], [s * r * 1.05, 0.62, c * r * 1.18], [s * r * 1.2, 0.34, c * r * 1.32], [s * r * 1.3, 0.05, c * r * 1.38]], 0.115, hair, [s, 0.2, c], R)
  }
  C.beginCore()
  for (let i = 0; i < 9; i++) {
    const side = i % 2 ? 1 : -1
    const a = side * (0.36 + R() * 0.16)
    const b = side * (0.34 + R() * 0.22)
    const [y0, y1, r] = [0.86 + R() * 0.2, 1.42 + R() * 0.34, 0.6 * big]
    C.tube([[Math.sin(a) * r, y0, Math.cos(a) * r + 0.05], [Math.sin((a + b) / 2) * (r + 0.05), (y0 + y1) / 2, Math.cos((a + b) / 2) * (r + 0.09)], [Math.sin(b) * r * 0.9, y1, Math.cos(b) * r * 0.9 + 0.04]], () => 0.026, { sides: 4, seg: 4, color: () => HAIR[hair].root.map((v) => v * 0.35), gloss: 0.1 })
  }
  // 배를 두른 끈
  C.begin([0, 1, 0.6])
  C.tube([[-0.72 * big, 1.3, 0.42], [-0.44, 1.12, 0.76 * big], [0, 0.98, 0.86 * big], [0.46, 0.92, 0.76 * big], [0.78 * big, 0.96, 0.4]], () => 0.05, { sides: 6, seg: 14, lobes: 2, amp: 0.2, twist: 34, out: [0, 0, 1], grain: GRAIN.plain, color: () => CORD, cap: true })
  // 탈: 크고, 가슴이 보이게 치켜들었다
  if (!moss) {
    C.attachMask(goatMask(), [0, 2.44, 0.44], [-0.5, 0, 0], 1.22)
    return C
  }
  C.attachMask(trollMask(0.24, 0.27, 0.095, 0.05, 0.062, 0xb98d5e), [0, 2.3, 0.6], [-0.42, 0, 0], 1.5)
  C.attachMask(trollMask(0.29, 0.2, 0.12, 0.02, 0.055, 0x96785c), [-0.66, 1.86, 0.62], [-0.5, -0.45, 0.14], 1.25)
  C.attachMask(trollMask(0.17, 0.29, 0.068, 0.07, 0.05, 0xc0a27a), [0.7, 1.82, 0.6], [-0.5, 0.48, -0.12], 1.25)
  // 탈 뒤를 메우는 목덜미. 풀릴 때 통째로 구르면 매끈한 공으로 보인다
  C.beginCore([0, 2.05, -0.12])
  C.add(lumpy(ball(0, 2.05, -0.12, 0.52, 0.42, 0.48), 0.05, 4, 3), () => HAIR.moss.mid, { grain: GRAIN.moss, gloss: 0.05 })
  return C
}

// ===== 달려들기 앞의 늑대: 배를 땅에 붙이고 등털을 세워 앞을 겨눈다 =====
export function crouch(): Clay {
  const C = new Clay(0.04)
  const R = rng(40)
  const tuft = (pts: V3[], r: number, out: V3, ao = 0.4) => bundle(C, pts, r, 'fur', out, R, ao)
  C.beginCore()
  C.tube([[0, 0.58, -0.85], [0, 0.58, -0.45], [0, 0.48, 0.15], [0, 0.44, 0.55]], (t) => 0.08 + 0.2 * Math.sin(clamp(t * 0.8 + 0.15) * Math.PI), { sides: 10, seg: 6, grain: GRAIN.plain, color: () => VOID, ao: () => 0.12, gloss: 0 })
  // 여럿이 한꺼번에 웅크리므로 다발을 굵고 적게 쓴다 (선 늑대와 같은 무게)
  const rows = 5
  const each = 7
  for (let L = 0; L < rows; L++) {
    const t = L / (rows - 1)
    const [z, y, r] = [lerp(-0.72, 0.62, t), 0.62 - 0.2 * t, 0.13 + 0.2 * Math.sin((0.16 + t * 0.7) * Math.PI)]
    for (let i = 0; i < each; i++) {
      const a = ((i + (L % 2) * 0.5) / (each - 1) - 0.5) * 3.9
      const [s, c] = [Math.sin(a), Math.cos(a)]
      const top = Math.max(0, c) ** 3
      const l = (0.5 + 0.1 * top + 0.1 * Math.abs(s)) * (0.88 + R() * 0.24)
      const up = (0.1 + 0.55 * smoothstep(0.62, 0.95, t)) * top + 0.02
      const out = 0.2 * Math.abs(s) + 0.04
      const p = (u: number): V3 => [s * (r + l * out * u) * 1.12, Math.max(0.04, y + c * r * 0.9 + l * up * (u - u * u * 0.35) - (1 - top) * 0.34 * u * u), z - l * u * (1 - 0.35 * top)]
      tuft([p(0), p(0.33), p(0.66), p(1)], 0.14, [s, Math.max(0.2, c), 0], 0.32)
    }
  }
  for (const s of [-1, 1]) {
    // 앞으로 뻗어 땅을 움켜쥔 앞다리
    for (let i = 0; i < 3; i++) {
      const x = s * (0.36 + i * 0.09)
      const h = (i % 2) * 0.04
      tuft([[s * 0.26, 0.42 + h, 0.3], [x, 0.3 + h, 0.66], [x * 1.12, 0.12 + h, 1.02], [x * 1.18, 0.035, 1.42 - i * 0.07]], 0.11 - i * 0.004, [s * 0.4, 1, 0])
    }
    for (let i = 0; i < 3; i++) {
      const a = i / 2
      tuft([[s * 0.2, 0.72 - a * 0.1, -0.55 + a * 0.12], [s * (0.46 + a * 0.04), 0.52 - a * 0.1, -0.62 + a * 0.2], [s * (0.5 + a * 0.05), 0.24, -0.62 + a * 0.26], [s * (0.48 + a * 0.06), 0.03, -0.42 + a * 0.26]], 0.14, [s, 0.3, 0])
    }
  }
  for (let i = 0; i < 5; i++) {
    const [x, y] = [Math.sin((i / 5) * TURN) * 0.09, Math.cos((i / 5) * TURN) * 0.09]
    tuft([[x * 0.6, 0.74 + y * 0.6, -0.7], [x * 1.3, 0.92 + y * 1.3, -1.05], [x * 1.5, 0.98 + y * 1.5, -1.45], [x * 0.5, 0.9 + y * 0.5, -1.95 - (i % 3) * 0.08]], 0.1, [x * 11, y * 11, 0])
  }
  // 목덜미: 탈 뒤를 빙 둘러 덮는 갈기
  for (let i = 0; i < 9; i++) {
    const a = (i / 8 - 0.5) * 4.4
    const [s, c] = [Math.sin(a), Math.cos(a)]
    tuft([[s * 0.17, 0.52 + c * 0.17, 0.74], [s * 0.32, 0.54 + c * 0.32, 0.62], [s * 0.42, Math.max(0.1, 0.5 + c * 0.42), 0.36], [s * 0.44, Math.max(0.05, 0.42 + c * 0.5), 0.02]], 0.14, [s, c, 0.4], 0.35)
  }
  C.attachMask(wolfMask(), [0, 0.52, 0.8], [0.02, 0, 0], 1)
  return C
}

// ===== 잎 탈: 떼로 날아 한 방향으로 훑고 지나간다. 얼굴의 가운데가 원점이다 =====
const LEAF = { mid: rgb(0xbd9458), edge: rgb(0x7e4a2e), vein: rgb(0xe2cc9c) }

const side = (a: V3, b: V3): V3 => {
  const v = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const l = Math.hypot(...v) || 1
  return v.map((k) => k / l) as V3
}
/** 잎 한 장: from 에서 along 쪽으로 length 만큼. face 는 앞면이 보는 쪽 */
function blade(C: Clay, from: V3, along: V3, length: number, width: number, bright: number, bend = 0.1, fine = 6, face: V3 = [0, 0.6, 0.8]) {
  const l = Math.hypot(...along)
  const D = along.map((v) => v / l) as V3
  const S = side(D, face)
  const N = side(S, D)
  C.begin(from.map((v, k) => v + D[k]! * length * 0.5) as V3)
  C.sheet(4, fine, (u, v) => {
    const s = (u - 0.5) * 2
    const half = Math.sin(Math.min(1, v * 0.97 + 0.03) ** 0.72 * Math.PI) ** 0.85 * width * 0.5
    const drop = bend * length * v * v + Math.abs(s) * half * 0.2
    return [0, 1, 2].map((k) => from[k]! + S[k]! * s * half + D[k]! * v * length - N[k]! * drop) as V3
  }, (u, v) => {
    const s = Math.abs(u - 0.5) * 2
    return mix(mix(LEAF.mid, LEAF.edge, s * 0.8 + v * 0.35 - 0.15), LEAF.vein, smoothstep(0.3, 0, s) * 0.4).map((c) => c * bright)
  }, { trans: 0.35, gloss: 0.15 })
}

/** 마른 잎을 포개 묶은 얼굴: 뺨 둘은 아래로 벌어지고, 눈썹 둘은 치켜 오르고, 가운데 긴 잎이 부리처럼 앞으로 휜다. 눈은 잎 사이로 보이는 어둠이다 */
export function leafMask(): Clay {
  const C = new Clay(0.04, false)
  C.beginCore([0, 0, 0.05])
  C.sheet(2, 14, (u, v) => [Math.cos(v * TURN) * u * 0.2, 0.02 + Math.sin(v * TURN) * u * 0.17, 0.045 - u * u * 0.02], () => VOID, { gloss: 0 })
  for (const m of [-1, 1]) {
    blade(C, [m * 0.025, 0.055, 0.075], [m * 0.56, -1, 0.05], 0.44, 0.215, 0.92, 0.1, 8, [m * 0.45, 0.12, 1])
    blade(C, [m * 0.01, 0.065, 0.105], [m, 0.8, -0.16], 0.44, 0.16, 1, 0.08, 8, [m * 0.1, -0.25, 1])
  }
  blade(C, [0, 0.215, 0.105], [0, -1, 0.42], 0.5, 0.12, 1.08, 0.34, 8, [0, 0.42, 1])
  // 날개: 양옆으로 긴 잎 둘씩
  for (const m of [-1, 1]) {
    blade(C, [m * 0.1, 0.04, -0.02], [m * 0.98, 0.2, -0.3], 0.78, 0.36, 1, 0.14, 8)
    blade(C, [m * 0.1, -0.03, -0.04], [m * 0.96, -0.27, -0.3], 0.52, 0.27, 0.8)
  }
  // 뒤로 끄는 마른 잎
  const R = rng(9)
  for (let i = 0; i < 4; i++) blade(C, [(R() - 0.5) * 0.35, (R() - 0.5) * 0.3, -0.6 - i * 0.3], [(R() - 0.5) * 0.7, (R() - 0.5) * 0.7, -1], 0.26 - i * 0.022, 0.13 - i * 0.012, 0.75, 0.2, 3)
  C.wings()
  return C
}

// ===== 성소: 벼락에 속이 빈 큰 나무 밑동과 그 앞의 모닥불 =====
/** 불이 타는 자리 (모델 안의 미터) */
export const HEARTH: V3 = [0, 0.34, 1.75]

export function shrine(): Clay {
  const C = new Clay(0.09)
  const R = rng(41)
  const [bark, dark, moss, heart] = [rgb(0x6a5442), rgb(0x33281f), rgb(0x5f6c40), rgb(0xa87a4c)]
  const trunk: Solid = {
    d: (x, y, z) => {
      const a = Math.atan2(x, z)
      const r = Math.hypot(x, z)
      const flare = 0.95 * Math.exp(-Math.max(0, y) * 1.7) * (0.55 + 0.45 * Math.cos(a * 5 + 0.6))
      const outer = 1.18 - 0.05 * y + flare + 0.05 * Math.sin(a * 13 + Math.sin(y * 1.6) * 1.3)
      const top = 2.75 + 0.55 * Math.sin(a * 2 + 2.2) + 0.32 * Math.sin(a * 7 + 1)
      const open = Math.abs(a) * Math.max(r, 0.4) - Math.max(0.22 + 0.1 * Math.max(0, y - 2), 0.8 - 0.23 * y - 0.05 * Math.sin(y * 6))
      return Math.max(r - outer, 0.86 - 0.03 * y - r, y - top, z > 0 ? -open : -9) * 0.55
    },
    box: [-2.4, -0.15, -2.4, 2.4, 3.9, 2.4],
  }
  C.add(trunk, (x, y, z, nx, _ny, nz) => {
    const n = noise(x * 3, y * 2, z * 3, 4)
    // 안쪽 벽은 불빛을 받아 아래가 따뜻하다
    if (nx * x + nz * z < -0.2 * Math.hypot(x, z)) return mix(rgb(0x2a1a10), rgb(0x8b5424), 0.75 - y * 0.2 + n * 0.5)
    if (y > 2.2) return mix(mix(dark, bark, n * 1.3), heart, smoothstep(0.2, 0.5, n) * smoothstep(2.3, 2.9, y) * 0.7)
    return mix(mix(dark, bark, n * 1.3), moss, smoothstep(0.52, 0.66, noise(x * 1.7 + 4, y * 1.5, z * 1.7, 9)) * 0.75)
  }, { grain: GRAIN.wood, uv: (x, y, z) => [y * 0.45 + 0.05 * Math.sin(x * 9), Math.atan2(x, z) * 0.9 + 0.12 * Math.sin(y * 3 + x * 2)], gloss: 0.1 })
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TURN + 0.2
    C.add(lumpy(ball(Math.sin(a) * 0.62, 0.13, HEARTH[2] + Math.cos(a) * 0.58, 0.2 + R() * 0.05, 0.17 + R() * 0.05, 0.17), 0.04, 5, i + 3), (x, _y, z) => mix(rgb(0x68727c), rgb(0x2c2a2c), smoothstep(0.62, 0.42, Math.hypot(x, z - HEARTH[2])) * 0.8), { grain: GRAIN.moss, cell: 0.06, gloss: 0.1 })
  }
  C.add(lumpy(ball(0, 0.05, HEARTH[2], 0.46, 0.1, 0.42), 0.04, 6, 2), (x, y, z) => mix(rgb(0x1a1412), rgb(0xff7a1c), smoothstep(0.45, 0.66, noise(x * 11, y * 9, z * 11, 6))), { glow: 1.6, gloss: 0, cell: 0.05 })
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257 + 0.3
    const [s, c] = [Math.sin(a), Math.cos(a)]
    C.tube([[s * 0.42, 0.1, HEARTH[2] + c * 0.38], [s * 0.14, 0.3, HEARTH[2] + c * 0.12], [-s * 0.1, 0.44, HEARTH[2] - c * 0.08]], () => 0.055, { sides: 6, seg: 5, grain: GRAIN.bark, color: (t) => mix(rgb(0x4c3626), rgb(0x120c0a), smoothstep(0.3, 0.8, t)), cap: true })
  }
  // 앉는 통나무 둘
  for (const [x, z, yaw, l] of [[-1.95, 2.35, 1.05, 0.72], [1.95, 2.45, -1, 0.66]] as const) {
    const [s, c] = [Math.sin(yaw) * l, Math.cos(yaw) * l]
    C.tube([[x - s, 0.2, z - c], [x, 0.21, z], [x + s, 0.2, z + c]], () => 0.24, { sides: 10, seg: 6, lobes: 7, amp: 0.03, grain: GRAIN.bark, color: () => mix(bark, rgb(0x9a7c5c), 0.35), cap: true, gloss: 0.1 })
  }
  return C
}
