import { ball, block, carve, clamp, Clay, GRAIN, join, lerp, lumpy, mix, noise, place, rgb, rng, rod, type Baked, type Color, type Paint, type Solid, type V3 } from './clay'

/** 짚탈: 층층이 묶어 늘어뜨린 다발이 몸이고 그 위에 탈을 얹는다. 속은 까맣게 비었다. 모두 +z 를 본다 */

const TURN = Math.PI * 2
export const CORD = rgb(0x5a3a26)
const WOOD = rgb(0xc99f70)
const WOOD_DARK = rgb(0x8c6646)
const INK = rgb(0x2b3342)
const CHALK = rgb(0xd9d2c0)
export const VOID: Color = [0.0012, 0.0014, 0.002]
/** 탈이 앞으로 들린 각도: 내려다보는 카메라에 얼굴이 보이게 */
const TILT = 0.61

export type HairKind = 'straw' | 'fur' | 'flax' | 'moss'
export const HAIR: Record<HairKind, { root: Color; mid: Color; tip: Color; gloss: number; /** 끝이 갈라지는 갈래 */ ends: number }> = {
  straw: { root: rgb(0x86683e), mid: rgb(0xc9ab74), tip: rgb(0xe2cc9c), gloss: 0.22, ends: 4 },
  fur: { root: rgb(0x30323a), mid: rgb(0x72757e), tip: rgb(0xb2b4b8), gloss: 0.45, ends: 3 },
  flax: { root: rgb(0x5b5954), mid: rgb(0x9b9890), tip: rgb(0xc4c0b4), gloss: 0.1, ends: 4 },
  moss: { root: rgb(0x3a4230), mid: rgb(0x78804e), tip: rgb(0xaaac78), gloss: 0.22, ends: 4 },
}

/** 굵은 다발 하나: 몸통은 골이 진 묶음, 끝은 서넛으로 뾰족하게 갈라진다. 쓰러지면 다발째 날아간다 */
export function bundle(C: Clay, pts: V3[], r: number, kind: HairKind, out: V3, R: () => number, ao0 = 0.3, loose = true) {
  const H = HAIR[kind]
  const bright = 0.8 + R() * 0.42
  const color = (t: number) => mix(mix(H.root, H.mid, t * 2.6), H.tip, (t - 0.55) * 1.7).map((v) => v * bright)
  const at = (t: number): V3 => {
    const q = Math.min(pts.length - 1.001, t * (pts.length - 1))
    const i = Math.floor(q)
    return [0, 1, 2].map((k) => lerp(pts[i]![k]!, pts[i + 1]![k]!, q - i)) as V3
  }
  const ao = (t: number) => lerp(ao0, 1, clamp(t * 1.7))
  const grain = kind === 'moss' ? GRAIN.moss : GRAIN.straw
  if (loose) C.begin(at(0.5))
  if (kind === 'flax') {
    // 삼끈: 꼬인 줄 아래쪽에 매듭이 하나, 끝은 풀려 있다
    const twist = R() * 6
    const knot = 0.62 + R() * 0.2
    C.tube(pts, (t) => r * (0.62 + 0.16 * Math.sin(t * 9 + twist)) * (1 + 0.95 * Math.exp(-(((t - knot) / 0.05) ** 2))) * (t > 0.97 ? 0.5 : 1), { sides: 6, seg: 10, lobes: 3, amp: 0.14, twist: 14, flat: 0.8, out, color, ao, gloss: H.gloss })
    const a = at(0.96)
    const b = at(1)
    for (let i = 0; i < H.ends; i++) {
      const g = R() * TURN
      const end = (k: number, down: number): V3 => [b[0] + Math.cos(g) * r * k, b[1] + (b[1] - a[1]) * down, b[2] + Math.sin(g) * r * k]
      C.tube([a, end(0.5, 1.2), end(1.1, 3.4)], (t) => r * 0.34 * (1 - t) + 0.002, { sides: 4, seg: 2, out, color: () => color(0.95), gloss: H.gloss })
    }
    return
  }
  C.tube(pts, (t) => r * (0.55 + 0.75 * Math.sin(clamp(t * 1.25 + 0.12) * 2.2)) * (t > 0.72 ? Math.max(0.04, 1 - ((t - 0.72) / 0.28) ** 1.5) : 1), {
    sides: 8, seg: 5, lobes: 4, amp: 0.13, twist: 0.8, flat: 0.62, out, grain, color, ao, trans: 0.12, gloss: H.gloss,
  })
  const mid = at(0.5)
  const tip = at(1)
  const along: V3 = [tip[0] - mid[0], tip[1] - mid[1], tip[2] - mid[2]]
  const side: V3 = [along[1] * out[2] - along[2] * out[1], along[2] * out[0] - along[0] * out[2], along[0] * out[1] - along[1] * out[0]]
  const sl = Math.hypot(...side) || 1
  for (let i = 0; i < H.ends; i++) {
    const u = (i / (H.ends - 1) - 0.5) * 2
    const w = u + (R() - 0.5) * 0.4
    const more = (R() * 0.34 - Math.abs(u) * 0.08) * 0.9
    const lift = (R() - 0.3) * r * 0.9
    const off = (p: V3, s: number, o: number): V3 => [0, 1, 2].map((k) => p[k]! + (side[k]! / sl) * s + out[k]! * o) as V3
    const end: V3 = [tip[0] + along[0] * more, tip[1] + along[1] * more, tip[2] + along[2] * more]
    C.tube([off(at(0.42), w * r * 0.45, r * 0.25), off(at(0.74), w * r * 0.78, r * 0.32), off(end, w * r * 1.55, lift)], (t) => r * 0.38 * (t < 0.6 ? 0.8 + t * 0.3 : (1 - (t - 0.6) / 0.4) * 0.98) + 0.003, {
      sides: 4, seg: 3, flat: 0.75, out, grain, color: (t) => color(0.45 + t * 0.55), ao: (t) => ao(0.4 + t * 0.6), trans: 0.15, gloss: H.gloss,
    })
  }
}

/** 층 하나: 다발 수, 묶인 높이, 그 자리 굵기, 늘어뜨린 길이 */
type Layer = [count: number, y: number, r: number, len: number]
interface BodyOpt {
  seed: number
  hair: HairKind
  /** 아래층부터 */
  layers: Layer[]
  /** 다발의 굵기 */
  width: number
  /** 갈색 끈을 두르는 층 */
  cords?: number[]
  /** 앞가슴이 벌어진 정도 (라디안). 벌어지면 속의 어둠도 비운다 */
  gap?: number
  /** 속의 어둠이 아래에서 얼마나 굵나 (맨 아래층의 반지름에 곱한다) */
  core?: number
}
/** 속 빈 몸 */
export function body(C: Clay, o: BodyOpt) {
  const R = rng(o.seed)
  const low = o.layers[0]!
  const high = o.layers[o.layers.length - 1]!
  C.beginCore()
  if (!o.gap) C.tube([[0, 0.1, 0], ...o.layers.map(([, y]): V3 => [0, y, 0])], (t) => lerp(low[2] * (o.core ?? 1.18), high[2] * 0.8, t), { sides: 10, seg: 5, grain: GRAIN.plain, color: () => VOID, ao: () => 0.12, gloss: 0 })
  const spread = { flax: 0.1, fur: 0.24, straw: 0.36, moss: 0.36 }[o.hair]
  o.layers.forEach(([count, y, r0, len], L) => {
    for (let i = 0; i < count; i++) {
      let a = ((i + (L % 2) * 0.5) / count) * TURN + (R() - 0.5) * 0.22
      if (o.gap) {
        // 앞(+z)을 비우고, 비킨 다발은 가장자리에 겹친다. 어깨 층은 그대로 둔다
        const d = Math.atan2(Math.sin(a), Math.cos(a))
        if (Math.abs(d) < o.gap / 2 && L < 2) continue
        if (L < 3 && Math.abs(d) < 1.5) a = d + Math.sign(d) * 0.34 * (1 - Math.abs(d) / 1.5)
      }
      const [ca, sa] = [Math.sin(a), Math.cos(a)]
      const l = len * (0.88 + R() * 0.24)
      const out = l * (spread + R() * 0.1)
      const drop = Math.sqrt(Math.max(0.04, l * l - out * out))
      const p = (t: number): V3 => {
        const rad = r0 + out * (t < 0.5 ? t * 1.25 : 0.625 + (t - 0.5) * 0.75)
        return [ca * rad, y - drop * t, sa * rad]
      }
      const pts = [p(0), p(0.33), p(0.66), p(1)]
      if (L === 0) pts[3]![1] = Math.max(0.03 + R() * 0.04, pts[3]![1])
      bundle(C, pts, ((TURN * r0) / count) * o.width * (0.92 + R() * 0.2), o.hair, [ca, 0.25, sa], R, L === 0 ? 0.25 : 0.32)
    }
  })
  for (const L of o.cords ?? []) {
    const [, y0, r0] = o.layers[L]!
    const y = y0 - 0.115
    const r = r0 + 0.098
    C.begin([0, y, r * 0.5])
    for (const k of [0, 1])
      C.tube(
        Array.from({ length: 25 }, (_, i): V3 => {
          const a = (i / 24) * TURN
          return [Math.sin(a) * r, y + 0.012 + k * 0.058 + Math.sin(a * 2 + k) * 0.012, Math.cos(a) * r]
        }),
        () => 0.036,
        { sides: 5, seg: 24, lobes: 2, amp: 0.2, twist: 90, out: [0, 1, 0], grain: GRAIN.plain, color: () => CORD, gloss: 0.1 },
      )
  }
}

// ===== 탈: 가운데가 원점이다 =====
/** 탈의 면을 뽑는 칸 */
const CELL = 0.036
const front = (z: number) => block(0, 0, z - 1, 2, 2, 1, 0.01)
const mirrored = <T>(f: (side: number) => T) => [-1, 1].map(f)
const faceUv = (x: number, y: number, z: number): [number, number] => [x + z * 0.6, y - z * 0.25]
/** 구멍 속은 새까맣고, 가장자리는 검댕이 밴 듯 짙다 */
const withHoles = (holes: Solid[], base: Paint, soot = 0.05): Paint => (x, y, z, a, b, c) => {
  const d = Math.min(...holes.map((h) => h.d(x, y, z)))
  if (d < 0.01) return VOID
  const v = base(x, y, z, a, b, c)
  return d < soot ? v.map((e) => e * lerp(0.16, 1, clamp((d - 0.01) / (soot - 0.01)) ** 1.4)) : v
}
/** 탈에 붙었다가 쓰러지면 먼저 꺼지는 것 */
const fading = (C: Clay, add: () => void) => {
  C.beginCore()
  add()
  C.begin([0, 0, 0])
}
/** 탈 뒤를 막는 어둠. 쓰러진 탈은 구르며 뒤를 보이므로 그때는 없앤다 */
const back = (C: Clay, s: Solid) => fading(C, () => C.add(s, () => VOID, { cell: 0.06, shade: 0.1, gloss: 0 }))
/** 되풀이되는 줄무늬: 줄 가운데에서 떨어진 거리 */
const stripe = (v: number, every: number) => Math.abs(((v + 4) % every) - every / 2)

/** 마디진 뿔 */
function horn(C: Clay, pts: V3[]) {
  const ring = (t: number) => Math.max(0, Math.sin(t * 52))
  C.tube(pts, (t) => 0.108 * (1 - t * 0.86) * (1 + 0.13 * ring(t) * (1 - t)), {
    sides: 8, seg: 44, flat: 0.82, grain: GRAIN.wood, color: (t) => mix(rgb(0x5e4a38), rgb(0xd8c39c), t).map((v) => v * (0.72 + 0.4 * ring(t))), gloss: 0.3, cap: true,
  })
}

/** 염소: 이마는 넓고 코는 길고 좁다. 큰 뿔 둘이 위로 솟았다가 뒤로 말려 옆으로 내려온다 */
export function goatMask(): Baked {
  const C = new Clay(CELL, false)
  const eyes = mirrored((s) => place(ball(0, 0, 0, 0.102, 0.078, 0.3), [s * 0.158, 0.105, 0.14], [0, s * 0.35, s * -0.38]))
  const holes = [...eyes, ...mirrored((s) => place(ball(0, 0, 0, 0.02, 0.044, 0.08), [s * 0.055, -0.405, 0.235], [0, 0, s * 0.5])), block(0, -0.478, 0.24, 0.08, 0.015, 0.13, 0.012)]
  const face = join(0.1, ball(0, 0.16, 0, 0.295, 0.27, 0.17), ball(0, -0.12, 0.05, 0.185, 0.34, 0.165), ball(0, -0.42, 0.1, 0.135, 0.125, 0.14), rod([0, 0.3, 0.12], 0.05, [0, -0.36, 0.215], 0.062), ...mirrored((s) => rod([s * 0.07, 0.215, 0.165], 0.036, [s * 0.265, 0.185, 0.09], 0.032)))
  const paint: Paint = (x, y) => {
    let v = mix(WOOD, WOOD_DARK, (0.12 - y) * 0.9 + noise(x * 7, y * 7, 1) * 0.3 - 0.1)
    if (y > 0.235 && stripe(Math.abs(x) * 0.9 + y * 0.55, 0.115) < 0.016) v = v.map((e) => e * 0.32)
    const rim = Math.min(...eyes.map((h) => h.d(x, y, 0.14)))
    if (rim > 0.028 && rim < 0.044 && y > 0.14) v = CHALK
    if (Math.abs(x) < 0.05 && y < 0.14 && y > -0.3 && (y + 3) % 0.105 < 0.04) v = CHALK
    return y < -0.34 ? mix(v, INK, 0.65) : v
  }
  back(C, join(0.05, ball(0, 0.1, -0.03, 0.27, 0.24, 0.05), ball(0, -0.22, -0.01, 0.15, 0.28, 0.05)))
  C.add(carve(0.02, face, front(-0.05), ...holes), withHoles(holes, paint), { grain: GRAIN.wood, uv: faceUv, gloss: 0.22 })
  for (const s of [-1, 1]) {
    const ear = carve(0.02, ball(0, 0, 0, 0.17, 0.068, 0.034), ball(0.01, 0, 0.034, 0.12, 0.038, 0.03))
    C.add(place(ear, [s * 0.4, 0.1, -0.03], [0.1, s * 0.35, s * -0.42]), (x) => WOOD_DARK.map((v) => v * (Math.abs(x) > 0.46 ? 0.6 : 0.9)), { grain: GRAIN.wood, uv: faceUv })
    horn(C, [[s * 0.115, 0.32, 0.03], [s * 0.2, 0.6, -0.05], [s * 0.37, 0.79, -0.2], [s * 0.6, 0.76, -0.33], [s * 0.735, 0.55, -0.33], [s * 0.7, 0.34, -0.22], [s * 0.555, 0.27, -0.1], [s * 0.48, 0.36, -0.02]])
  }
  const R = rng(7)
  for (let i = -2; i <= 2; i++) {
    const x = i * 0.035
    bundle(C, [[x, -0.47, 0.12], [x * 1.3, -0.6, 0.16], [x * 1.5, -0.8 + Math.abs(i) * 0.05, 0.15]], 0.034, 'straw', [0, 0, 1], R, 0.5, false)
  }
  return C.bake()
}

/** 늑대: 앞으로 길게 나온 주둥이, 바짝 선 귀 */
export function wolfMask(): Baked {
  const C = new Clay(CELL, false)
  const eyes = mirrored((s) => place(ball(0, 0, 0, 0.098, 0.06, 0.28), [s * 0.165, 0.075, 0.13], [0, s * 0.4, s * 0.42]))
  const holes = [...eyes, ball(0, 0, 0.7, 0.058, 0.04, 0.05), block(0, -0.205, 0.42, 0.2, 0.016, 0.3, 0.01)]
  const face = join(0.09, ball(0, 0.08, 0, 0.33, 0.28, 0.17), ball(0, -0.12, 0.06, 0.25, 0.22, 0.16), rod([0, -0.03, 0.12], 0.15, [0, -0.085, 0.6], 0.088), rod([0, -0.2, 0.1], 0.105, [0, -0.25, 0.5], 0.058), ...mirrored((s) => rod([s * 0.09, 0.15, 0.16], 0.034, [s * 0.27, 0.215, 0.07], 0.03)))
  const tan = rgb(0xb08a62)
  const dark = rgb(0x5e4f46)
  const paint: Paint = (x, y, z) => {
    const ax = Math.abs(x)
    let v = mix(tan, dark, ax * 2.2 - 0.2 + (y > 0.1 ? 0.15 : 0))
    if (ax > 0.17 && y < 0 && z < 0.2 && stripe(ax - y * 0.8 + z * 0.3, 0.12) < 0.016) v = v.map((e) => e * 0.35)
    const rim = Math.min(...eyes.map((h) => h.d(x, y, 0.13)))
    if (rim > 0.024 && rim < 0.04 && z < 0.24 && y > 0.1) v = CHALK
    if (ax < 0.045 && z > 0.2 && z < 0.58 && (z + 3) % 0.12 < 0.05 && y > -0.12) v = CHALK
    if (ax < 0.025 && y > 0.12) v = CHALK
    return z > 0.62 ? INK.map((e) => e * 0.5) : v
  }
  back(C, join(0.05, ball(0, 0.05, -0.03, 0.3, 0.26, 0.05), rod([0, -0.12, 0.05], 0.05, [0, -0.17, 0.52], 0.03)))
  C.add(carve(0.015, face, front(-0.05), ...holes), withHoles(holes, paint, 0.045), { grain: GRAIN.wood, uv: faceUv, gloss: 0.22 })
  for (const s of [-1, 1]) {
    // 끝으로 갈수록 좁아지는 얇은 세모, 앞은 옴폭하다
    const wedge = (base: number, half: number, tall: number, depth: (z: number, v: number) => number): Solid => ({
      d: (x, y, z) => {
        const v = y - 0.5 + 0.26
        return Math.max(Math.abs((x - s * 0.23) * s - v * 0.1) - half * (1 - (v - base) / tall), depth(z, v), base - 0.02 - v) * 0.8
      },
      box: [s * 0.23 - 0.2, 0.2, -0.12, s * 0.23 + 0.2, 0.82, 0.1],
    })
    const ear = carve(0.02, wedge(0, 0.135, 0.56, (z, v) => Math.abs(z + 0.02 + (v - 0.26) * 0.1) - 0.04), wedge(0.04, 0.08, 0.46, (z, v) => 0.012 - z - (v - 0.28) * 0.1))
    C.add(ear, (_x, y, z) => mix(z > -0.01 ? INK : dark, dark, (y - 0.5) * 2), { grain: GRAIN.wood, uv: faceUv })
  }
  return C.bake()
}

/** 자작나무 껍질 한 장: 위아래는 찢겼고 양옆은 뒤로 말렸다. 눈은 가지가 떨어진 자리의 옹이 둘이고 그 속에 청록 불이 있다. 흰 타원에 세로 눈은 이름난 만화영화의 가면을 닮아 쓰지 않는다 */
function birchMask(): Baked {
  const C = new Clay(CELL, false)
  const [ex, ey] = [0.13, 0.1]
  const tilted = (rx: number, ry: number, rz: number, z: number, yaw = 0) => mirrored((s) => place(ball(0, 0, 0, rx, ry, rz), [s * ex, ey, z], [0, s * yaw, s * 0.24]))
  /** 찢긴 위아래와, 가운데가 불룩한 앞면 */
  const top = (x: number) => 0.5 + 0.055 * Math.sin(x * 21 + 0.7) + 0.045 * Math.sin(x * 47 + 2) + 0.2 * x
  const low = (x: number) => -0.47 + 0.045 * Math.sin(x * 19 + 2) + 0.04 * Math.sin(x * 43) + 0.16 * x
  const half = (y: number) => 0.285 + 0.018 * Math.sin(y * 9 + 1)
  const swell = (x: number) => 0.15 - 1.55 * x * x
  const slab: Solid = { d: (x, y, z) => Math.max(Math.abs(z - swell(x)) - 0.032, Math.abs(x) - half(y), y - top(x), low(x) - y) * 0.62, box: [-0.33, -0.68, -0.05, 0.33, 0.72, 0.2] }
  // 코와 입이 없고, 턱에서 위로 갈라진 틈 하나
  const crack: Solid = { d: (x, y, z) => Math.max(Math.abs(x - 0.028 * Math.sin(y * 13 + 0.6)) - Math.max(0, -0.17 - y) * 0.09, y + 0.17, Math.abs(z) - 0.4) * 0.7, box: slab.box }
  const holes = [...tilted(0.098, 0.054, 0.3, 0.1), crack]
  const [white, inner, soot] = [rgb(0xc9c3b2), rgb(0x86624a), rgb(0x2a2622)]
  back(C, ball(0, 0, -0.01, 0.25, 0.42, 0.05))
  C.add(carve(0.012, join(0.035, slab, ...tilted(0.15, 0.094, 0.055, swell(ex) + 0.004, 0.3)), front(-0.04), ...holes), withHoles(holes, (x, y, z) => {
    if (z < swell(x) - 0.014) return inner
    const edge = Math.min(top(x) - y, y - low(x), half(y) - Math.abs(x))
    const v = mix(white, inner, (0.07 - edge) / 0.035)
    // 옹이 위에서 양옆으로 흘러내린 검은 줄
    const u = Math.min(...mirrored((s) => Math.abs(x - s * (ex + 0.015))))
    return mix(v, soot, u < 0.165 ? 0.92 * clamp((0.036 * (1 - u / 0.19) - Math.abs(y - ey - 0.135 + u * 0.62)) / 0.012 + 0.5) : 0)
  }, 0.028), { grain: GRAIN.bark, uv: (x, y) => [x, y], gloss: 0.12 })
  fading(C, () => {
    for (const eye of tilted(0.074, 0.036, 0.02, 0.075)) C.add(eye, () => rgb(0x62e0cf), { glow: 2.6, gloss: 0, cell: 0.024 })
  })
  // 벗겨져 말린 가장자리 셋
  for (const [x, y, z, r, tall, a0, a1] of [[0.305, -0.17, 0.035, 0.06, 0.07, -1.2, 4.2], [-0.3, 0.33, 0.045, 0.052, 0.05, -2.4, 4], [-0.295, -0.3, 0.04, 0.046, 0.045, -2.2, 3.8]] as const)
    C.sheet(8, 1, (u, v) => [x + Math.sin(a0 + u * a1) * r, y + (v - 0.5) * 2 * tall, z + Math.cos(a0 + u * a1) * r], () => mix(inner, white, 0.4), { grain: GRAIN.bark })
  const twig = () => rgb(0x5d5048)
  for (const [x, l, k] of [[-0.1, 0.34, -0.7], [0.14, 0.42, 0.45]] as const) {
    const fork: V3 = [x + k * l * 0.3, 0.52 + l * 0.4, -0.02]
    C.tube([[x, 0.4, 0.03], fork, [x + k * l * 0.8, 0.5 + l, 0.02]], (t) => 0.028 * (1 - t * 0.8), { sides: 5, seg: 4, grain: GRAIN.bark, color: twig })
    C.tube([fork, [fork[0] - Math.sign(k) * 0.12, 0.5 + l * 0.86, 0]], (t) => 0.017 * (1 - t * 0.8), { sides: 4, seg: 2, grain: GRAIN.bark, color: twig })
  }
  return C.bake()
}

/** 이끼 트롤의 작은 탈: 반 너비 · 반 높이, 눈의 자리와 크기, 나무 색 */
export function trollMask(w: number, h: number, ex: number, ey: number, er: number, wood: number): Baked {
  const C = new Clay(0.032, false)
  const holes = [...mirrored((s) => ball(s * ex, ey, 0.1, er, er * 1.05, 0.25)), block(0, -h * 0.52, 0.12, w * 0.34, 0.018, 0.12, 0.015)]
  const base = rgb(wood)
  const paint: Paint = (x, y) => (Math.hypot(x / w, y / h) > 0.72 && stripe(Math.hypot(x, y * 0.9), 0.075) < 0.012 ? base.map((e) => e * 0.4) : base)
  back(C, ball(0, 0, -0.01, w * 0.9, h * 0.9, 0.045))
  C.add(carve(0.015, join(0.05, ball(0, 0, 0, w, h, 0.12), ball(0, -0.03, 0.12, 0.05, 0.085, 0.06)), front(-0.03), ...holes), withHoles(holes, paint, 0.035), { grain: GRAIN.wood, uv: faceUv, gloss: 0.2 })
  return C.bake()
}

// ===== 짚탈 넷 =====
export function goat(): Clay {
  const C = new Clay(0.04)
  body(C, { seed: 3, hair: 'straw', width: 0.52, cords: [0, 1, 2], layers: [[11, 0.62, 0.33, 0.66], [9, 0.95, 0.27, 0.5], [7, 1.22, 0.19, 0.38]] })
  C.attachMask(goatMask(), [0, 1.4, 0.2], [-TILT, 0, 0], 0.98)
  return C
}
export function wolf(): Clay {
  const C = new Clay(0.04)
  body(C, { seed: 4, hair: 'fur', width: 0.46, layers: [[15, 0.7, 0.33, 0.72], [13, 1.02, 0.29, 0.6], [11, 1.28, 0.22, 0.5]] })
  C.attachMask(wolfMask(), [0, 1.34, 0.2], [-TILT / 2, 0, 0], 1)
  return C
}
export function birch(): Clay {
  const C = new Clay(0.04)
  // 가는 삼끈 사이로 속의 어둠이 덩어리져 보이지 않게 다발은 굵고 속은 가늘다
  body(C, { seed: 5, hair: 'flax', width: 0.92, core: 0.72, layers: [[16, 0.8, 0.33, 0.78], [14, 1.12, 0.28, 0.62], [11, 1.36, 0.2, 0.46]] })
  C.attachMask(birchMask(), [0, 1.5, 0.16], [-TILT, 0, 0], 0.98)
  return C
}
/** 이끼 트롤: 이끼 덩어리에 탈 셋을 매달았다 */
export function troll(): Clay {
  const C = new Clay(0.08)
  body(C, { seed: 6, hair: 'moss', width: 0.6, layers: [[13, 0.62, 0.72, 0.66], [12, 1.02, 0.6, 0.62], [9, 1.38, 0.4, 0.56], [6, 1.66, 0.05, 0.52]] })
  C.attachMask(trollMask(0.24, 0.27, 0.095, 0.05, 0.062, 0xb98d5e), [0, 1.36, 0.52], [-TILT, 0.12, -0.08], 1.12)
  C.attachMask(trollMask(0.29, 0.2, 0.12, 0.02, 0.055, 0x96785c), [-0.4, 0.92, 0.74], [-TILT * 0.9, -0.42, 0.14], 1.05)
  C.attachMask(trollMask(0.17, 0.29, 0.068, 0.07, 0.05, 0xc0a27a), [0.44, 0.88, 0.72], [-TILT * 0.9, 0.45, -0.12], 1.05)
  C.beginCore()
  C.add(lumpy(ball(0, 1.12, 0, 0.62, 0.7, 0.62), 0.05, 4, 3), () => HAIR.moss.mid, { grain: GRAIN.moss, gloss: 0.05 })
  return C
}
