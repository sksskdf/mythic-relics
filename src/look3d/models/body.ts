import { B, HEMS, JOINT } from '../rig'
import { ball, carve, clamp, each, GRAIN, lerp, lumpy, mix, noise, place, rgb, rng, rod, smoothstep, type Color, type Solid, type V3 } from './clay'
import { between, cross, Doll, dot, free, join, MARK, only, plus, ring, unit, type Follow } from './doll'

/**
 * 이야기꾼 청년의 몸: 붉은 옷 한 장, 맨팔과 빈손, 바지, 염소 털을 두른 정강이, 신. 앞이 +z, 왼손이 +x, 땅이 y=0.
 * 옷은 몸통 · 소매 · 자락이 이어진 한 장이라 움직여도 찢어질 틈이 없다.
 */

const TURN = Math.PI * 2
const SIDES = [1, -1] as const
type Side = (typeof SIDES)[number]

const RED = rgb(0xd2382e)
const RED_DARK = rgb(0x8e2420)
const TRIM = rgb(0x6b4128)
const TRIM_DARK = rgb(0x452818)
const INSIDE = rgb(0x3f1a14)
const SKIN = rgb(0xd9a27c)
const KNUCKLE = rgb(0xc47a5a)
const TANNED = rgb(0x9a6a4c)
const TROUSERS = rgb(0x5a4d41)
const SHOE = rgb(0x654a35)
const SOLE = rgb(0x3a2c21)
const SHADE = rgb(0x14110f)
const LEATHER = rgb(0x5a3a26)
const BELT = rgb(0x4a2d1b)
const FUR = { root: rgb(0x3d2f23), mid: rgb(0x7d6549), tip: rgb(0xa98d66) }
const COLLAR = [rgb(0x43362b), rgb(0x7d6850)] as const

const WAIST: V3 = [0, 0.9, 0]
const CHEST: V3 = [0, 1.33, 0.02]
const NECK: V3 = [0, 1.555, 0.03]
/** 자락이 끝나는 높이와 그 끝을 두른 띠의 폭 */
const HEM = 0.625
const BAND = 0.066

// ===== 옷 =====
const TRUNK = rod([0, 0.95, 0], 0.19, CHEST, 0.205)
const SLEEVE = SIDES.map((s) => rod(JOINT.shoulder(s), 0.108, JOINT.elbow(s), 0.098))
/** 몸통은 허리와 가슴을 따른다 */
export const trunk: Follow = (_x, y) => {
  const up = smoothstep(0.96, 1.22, y)
  return [[B.hip, 1 - up], [B.chest, up]]
}
/** 옷: 소매는 위팔을, 자락은 제 뼈 넷(앞뒤 · 좌우)을 따른다. 어깨끈이 지나는 자리는 팔을 들어도 가슴에 붙어 있다 */
export const cloth: Follow = (x, y, z) => {
  const right = x > 0 ? 0 : 1
  const [off, far] = [SLEEVE[right]!.d(x, y, z), TRUNK.d(x, y, z)]
  const arm = Math.max(
    smoothstep(-0.2, 0.1, far - off) * smoothstep(0.1, 0.25, Math.abs(x)) * smoothstep(1, 1.2, y),
    // 소매 끝은 소매단과 함께 팔만 따른다
    smoothstep(-0.13, -0.05, past(right ? -1 : 1, x, y, z)) * smoothstep(0.034, 0.012, off) * smoothstep(0, 0.06, far),
  )
  const hem = 0.97 * smoothstep(0.97, 0.87, y)
  const left = smoothstep(-0.16, 0.16, x)
  const front = smoothstep(-0.18, 0.18, z)
  const up = smoothstep(0.96, 1.22, y)
  const flap = (i: 0 | 1 | 2 | 3) => [B.hem1 + i, hem * (HEMS[i][0] > 0 ? left : 1 - left) * (HEMS[i][1] > 0 ? front : 1 - front) * (1 - arm)] as const
  return [[B.hip, (1 - up) * (1 - arm) * (1 - hem)], [B.chest, up * (1 - arm) * (1 - hem)], [right ? B.armR : B.armL, arm], flap(0), flap(1), flap(2), flap(3)]
}

const crease = (x: number, y: number, z: number) => Math.sin(Math.atan2(x, z) * 3 + y * 22 + noise(x * 5, y * 5, z * 5, 7) * 5) * (0.55 + 0.45 * smoothstep(1.3, 1, y))
const skirt = (x: number, y: number, z: number) => {
  const t = clamp((0.98 - y) / 0.36)
  const wide = Math.hypot(x * 0.95, z) - lerp(0.183, 0.32, t ** 0.9)
  // 주름은 겉 가까이에서만 셈한다
  const fold = Math.abs(wide) > 0.08 ? 0 : Math.sin(Math.atan2(x, z) * 9 + noise(x * 3, y * 2, z * 3, 5) * 3) * 0.02 * t
  return Math.max(wide - fold, y - 1, HEM - y) * 0.75
}
const SKIRT = free(skirt, [-0.42, 0.58, -0.42, 0.42, 1.02, 0.42], ({ n, x, y, z }, out) => {
  for (let i = 0; i < n; i++) out[i] = skirt(x[i]!, y[i]!, z[i]!)
})
/** 소매마다 팔꿈치의 자리와 아래팔 쪽 */
const ELBOWS = SIDES.map((s) => ({ at: JOINT.elbow(s), to: unit(plus(JOINT.elbow(s), JOINT.shoulder(s), -1)) }))
/** 팔꿈치를 지나 소매 끝 쪽으로 얼마나 갔나 */
function past(s: Side, x: number, y: number, z: number) {
  const { at, to } = ELBOWS[s > 0 ? 0 : 1]!
  return (x - at[0]) * to[0] + (y - at[1]) * to[1] + (z - at[2]) * to[2]
}
/** 소매가 끝나는 자리: 팔꿈치 바로 위. 굽힌 팔이 소매단을 뚫지 않는다 */
const CUT = -0.036
/** 소매 끝의 자른 면과 소매단은 둘레의 겉과 똑같이 따라간다: 팔을 들어도 서로 벌어지거나 뚫지 않는다 */
const cuff = (s: Side): Follow => (x, y, z) => {
  const elbow = JOINT.elbow(s)
  const sleeve = unit(plus(elbow, JOINT.shoulder(s), -1))
  const from: V3 = [x - elbow[0], y - elbow[1], z - elbow[2]]
  return cloth(...plus(plus(elbow, sleeve, CUT), unit(plus(from, sleeve, -dot(from, sleeve))), 0.098))
}
/** 주름을 잡기 전의 옷. 어깨끈이 이 겉에 얹힌다 */
export const GARMENT = join(
  0.055,
  join(
    0.09,
    join(
      0.15,
      rod(WAIST, 0.18, CHEST, 0.205),
      rod(between(JOINT.shoulder(1), [0, 1.462, 0], 0.18), 0.098, between(JOINT.shoulder(-1), [0, 1.462, 0], 0.18), 0.098),
      rod(CHEST, 0.17, [0, 1.5, 0.01], 0.1),
      ball(0, 1.4, -0.05, 0.22, 0.16, 0.14),
    ),
    SKIRT,
  ),
  ...SIDES.map((s, i): Solid => {
    const sleeve = SLEEVE[i]!
    return free((x, y, z) => Math.max(sleeve.d(x, y, z), past(s, x, y, z) - CUT), sleeve.box, (at, out) => {
      each(sleeve, at, out)
      for (let i = 0; i < at.n; i++) out[i] = Math.max(out[i]!, past(s, at.x[i]!, at.y[i]!, at.z[i]!) - CUT)
    })
  }),
)
/** 주름은 겉 가까이에만 잡는다 */
const creased = (v: number, x: number, y: number, z: number) => (Math.abs(v) > 0.06 ? v : v - crease(x, y, z) * 0.0085)
const CLOTH = free((x, y, z) => creased(GARMENT.d(x, y, z), x, y, z), GARMENT.box.map((v, i) => v + (i < 3 ? -0.01 : 0.01)), (at, out) => {
  each(GARMENT, at, out)
  for (let i = 0; i < at.n; i++) out[i] = creased(out[i]!, at.x[i]!, at.y[i]!, at.z[i]!)
})
/** 둘레의 a 쪽에서 안으로 더듬어, 옷 겉에서 h 만큼 뜬 자리가 가운데에서 얼마나 먼지 */
function girth(a: number, y: number, h: number) {
  let r = 0.62
  for (let i = 0; i < 60; i++) {
    const d = CLOTH.d(Math.sin(a) * r, y, Math.cos(a) * r) - h
    if (d < 0.0008 || r < 0.08) break
    r -= Math.max(d * 0.9, 0.0008)
  }
  return r
}
const around = (a: number, r: number, y: number): V3 => [Math.sin(a) * r, y, Math.cos(a) * r]
/** 끝단의 천: 무늬 없는 밤색. v 는 띠의 폭 (0 아래 ~ 1 위) */
const trim = (u: number, v: number) => mix(TRIM, TRIM_DARK, noise(u * 40, v * 2, 3, 4) * 0.55 + 0.45 * smoothstep(0.78, 1, Math.abs(v - 0.5) * 2))

function garment(doll: Doll) {
  // 자락 속은 고깔처럼 비었다
  const inside = (y: number) => lerp(0.1, 0.285, clamp((0.82 - y) / 0.2))
  const cone = (x: number, y: number, z: number) => Math.max(Math.hypot(x * 0.95, z) - inside(y), y - 0.82)
  // 옆으로 멀어지면 멀어진 만큼의 0.95배, 위로 멀어지면 그만큼 커진다: 비스듬해도 0.67배는 된다
  const hollow = free(cone, [-0.3, -1, -0.285, 0.3, 0.82, 0.285], ({ n, x, y, z }, out) => {
    for (let i = 0; i < n; i++) out[i] = cone(x[i]!, y[i]!, z[i]!)
  }, [0.67, 0])
  const collar = ball(NECK[0], NECK[1] + 0.055, NECK[2] + 0.01, 0.092, 0.08, 0.092)
  const end = (x: number, y: number, z: number) => SLEEVE[x > 0 ? 0 : 1]!.d(x, y, z) < 0.014 && past(x > 0 ? 1 : -1, x, y, z) > CUT - 0.014
  /** 자락의 안쪽: 엎어져 자락이 들리면 보인다 */
  const lining = (x: number, y: number, z: number) => y < 0.835 && Math.hypot(x * 0.95, z) < inside(y) + 0.02
  // 끝단의 띠에 덮이는 자리는 띠의 빛깔이다: 자락이 크게 들려 띠를 비집고 나와도 붉은 점으로 비치지 않는다
  const red = (x: number, y: number, z: number) => end(x, y, z) || lining(x, y, z) ? INSIDE : y < HEM + BAND * 0.7 ? TRIM_DARK : mix(RED, RED_DARK, clamp((noise(x * 4, y * 4, z * 4, 6) - 0.5) * 1.6 + Math.max(0, -crease(x, y, z)) * 0.42))
  doll.mark = MARK.cloth
  doll.add(carve(0.025, CLOTH, hollow, collar), red, { grain: GRAIN.cloth, uv: (x, y, z) => [Math.atan2(x, z) * 0.3, y], gloss: 0.05 }, (x, y, z) => (end(x, y, z) ? cuff(x > 0 ? 1 : -1) : cloth)(x, y, z))
  doll.mark = MARK.none

  // 자락 끝의 띠: 속으로 접어 올린 단 셋 → 끝 → 겉 → 옷으로 스민다. 줄마다 [옷의 속(셋) · 겉에서 들어간 깊이, 자락 끝에서 잰 높이]
  const rows = [[-0.02, 0.066], [0.012, 0.055], [0.012, 0], [0.03, -0.016], [0, -0.015], [0, 0.018], [0, 0.046], [0, BAND - 0.006], [0.012, BAND]] as const
  const last = rows.length - 1
  const n = 64
  const wide = rows.map(([, h], j) => {
    if (j < 3) return Array.from({ length: n }, (_, i) => inside(HEM + h) / Math.hypot(Math.sin((i / n) * TURN) * 0.95, Math.cos((i / n) * TURN)))
    const r = Array.from({ length: n }, (_, i) => girth((i / n) * TURN, HEM + Math.max(0.01, h), 0.01))
    // 결이 고르게 이어지도록 옆과 섞되 옷보다 안으로는 들지 않는다
    return r.map((v, i) => Math.max(v, (r[(i + n - 1) % n]! + v + r[(i + 1) % n]!) / 3))
  })
  doll.sheet(n, last, (u, v) => {
    const j = Math.round(v * last)
    return around(u * TURN, wide[j]![Math.round(u * n) % n]! - rows[j]![0], HEM + rows[j]![1])
  }, {
    loop: true,
    out: (u, v) => around(u * TURN, v * last < 2.5 ? -1 : 1, v * last < 2.5 ? -0.4 : v * last < 3.5 ? -2 : 0),
    color: (u, v) => (v * last < 2.5 ? TRIM_DARK : trim(u, (v * last - 3) / (last - 3))),
    gloss: 0.12,
  }, cloth)

  // 허리띠와 앞으로 늘어진 끝
  const front = 0.35
  const on = (a: number, h: number, dy = 0) => {
    const y = 0.978 + Math.sin(a + 0.6) * 0.008 + dy
    return around(a, girth(a, y, 0) + h, y)
  }
  const strap = { sides: 6, flat: 0.42, grain: GRAIN.plain, color: () => BELT, gloss: 0.4 }
  doll.tube(Array.from({ length: 41 }, (_, i) => on(front + Math.PI + (i / 40) * TURN, 0.012)), () => 0.03, { ...strap, seg: 40, out: around(front + Math.PI, 1, 0) }, cloth)
  doll.tube([on(front, 0.026, 0.01), on(front + 0.03, 0.024, -0.06), on(front + 0.05, 0.018, -0.14), on(front + 0.05, 0.016, -0.21)], () => 0.024, { ...strap, seg: 7, cap: true, out: around(front, 1, 0) }, cloth)

  // 염소 털 목깃
  doll.add(
    lumpy(place(ring(0.1, 0.046), [NECK[0], NECK[1] + 0.018, NECK[2] - 0.004], [0.22, 0, 0]), 0.012, 22, 5),
    (x, y, z) => mix(...COLLAR, noise(x * 24, y * 24, z * 24, 4) * 1.6 - 0.3),
    { cell: 0.014, grain: GRAIN.cloth, gloss: 0.05 },
    only(B.chest),
  )
}

// ===== 팔과 손 =====
function arm(doll: Doll, s: Side) {
  const [elbow, wrist, hand] = [JOINT.elbow(s), JOINT.wrist(s), JOINT.hand(s)]
  const [upper, fore, end] = s > 0 ? [B.armL, B.foreL, B.handL] : [B.armR, B.foreR, B.handR]
  const sleeve = unit(plus(elbow, JOINT.shoulder(s), -1))
  const down = unit(plus(hand, elbow, -1))

  // 접은 소매단: 팔에 닿는 속 → 접힌 끝 → 겉 → 소매로 스민다. 줄마다 [반지름, 소매 끝에서 내려간 거리]. 옷이 잘린 면은 속 뒤에 숨는다
  const rows = [[0.045, 0.022], [0.0745, 0.024], [0.0785, 0.036], [0.0885, 0.048], [0.1045, 0.046], [0.1115, 0.036], [0.1125, 0.014], [0.1125, -0.02], [0.107, -0.032], [0.088, -0.036]] as const
  const side = unit(cross([0, 0, 1], sleeve))
  const face = cross(sleeve, side)
  const round = (u: number): V3 => plus(plus([0, 0, 0], side, Math.cos(u * TURN)), face, -Math.sin(u * TURN))
  doll.sheet(20, rows.length - 1, (u, v) => {
    const [r, h] = rows[Math.round(v * (rows.length - 1))]!
    return plus(plus(elbow, sleeve, CUT + h), round(u), r)
  }, { loop: true, out: (u, v) => plus(sleeve, round(u), v < 0.25 ? -1 : v < 0.45 ? 0.2 : 3), color: (u, v) => (v < 0.15 ? INSIDE : trim(u * 0.4, (v - 0.3) / 0.7)), gloss: 0.12 }, cuff(s))

  // 손바닥이 몸을 본다: 손가락은 앞뒤로 늘어서고 살짝 말렸다
  const across = unit(cross(down, unit([-s, 0, 0.1])))
  const row: V3 = across[2] > 0 ? across : [-across[0], -across[1], -across[2]]
  const palm = unit(cross(across, down))
  const curl: V3 = palm[0] * -s > 0 ? palm : [-palm[0], -palm[1], -palm[2]]
  const from = (p: V3, d: number, r: number, c: number) => plus(plus(plus(p, down, d), row, r), curl, c)
  const fingers = [-1.5, -0.5, 0.5, 1.5].map((i) => {
    const long = 1 - Math.abs(i - 0.4) * 0.1
    const a = from(hand, 0.03, i * 0.0225, 0)
    const b = from(a, 0.056 * long, i * 0.004, 0.008)
    return join(0.004, rod(a, 0.0165, b, 0.014), rod(b, 0.014, from(b, 0.042 * long, 0, 0.024), 0.0108))
  })
  const root = from(hand, -0.018, 0.036, 0.006)
  const knuckle = from(root, 0.042, 0.026, 0.016)
  const thumb = join(0.008, rod(root, 0.02, knuckle, 0.0165), rod(knuckle, 0.0165, from(knuckle, 0.034, 0.002, 0.012), 0.0125))
  const muscle = between(elbow, wrist, 0.35)
  doll.add(
    join(0.026, rod(plus(elbow, sleeve, -0.05), 0.056, muscle, 0.062), rod(muscle, 0.062, wrist, 0.034), join(0.007, ball(...hand, 0.026, 0.05, 0.046), ...fingers, thumb)),
    (x, y, z) => mix(mix(SKIN, KNUCKLE, clamp(1 - Math.hypot(x - hand[0] - down[0] * 0.03, y - hand[1] - down[1] * 0.03, z - hand[2] - down[2] * 0.03) * 11) * 0.4), TANNED, clamp(noise(x * 24, y * 24, z * 24, 9) * 1.6 - 0.75) * 0.4),
    { cell: 0.011, trans: 0.2 },
    (x, y, z) => {
      const k = smoothstep(-0.035, 0.03, dot([x - elbow[0], y - elbow[1], z - elbow[2]], down))
      const h = smoothstep(-0.025, 0.02, dot([x - wrist[0], y - wrist[1], z - wrist[2]], down))
      return [[upper, 1 - k], [fore, k * (1 - h)], [end, k * h]]
    },
  )
}

// ===== 다리 =====
/** 다리 안쪽은 그늘진다: 옆에서 볼 때 먼 다리가 가까운 다리와 갈라져 보인다 */
const shade = (color: Color, inside: number, deep: number): Color => mix(color, SHADE, smoothstep(-0.25, 0.6, inside) * deep)
/** 털 다발 하나: 골이 진 몸통과 뾰족하게 갈라진 끝 셋 */
function tuft(doll: Doll, pts: [V3, V3, V3], r: number, out: V3, inside: number, R: () => number, follow: Follow) {
  const bright = 0.8 + R() * 0.42
  const color = (t: number): Color => shade(mix(mix(FUR.root, FUR.mid, t * 2.6), FUR.tip, (t - 0.55) * 1.7).map((v) => v * bright), inside, 0.62)
  const at = (t: number) => (t < 0.5 ? between(pts[0], pts[1], t * 2) : between(pts[1], pts[2], t * 2 - 1))
  const ao = (t: number) => lerp(0.5, 1, clamp(t * 1.7))
  const hair = { grain: GRAIN.straw, flat: 0.62, out, gloss: 0.45 }
  doll.tube(pts, (t) => r * (0.55 + 0.75 * Math.sin(clamp(t * 1.25 + 0.12) * 2.2)) * (t > 0.72 ? Math.max(0.04, 1 - ((t - 0.72) / 0.28) ** 1.5) : 1), { ...hair, sides: 6, seg: 4, lobes: 4, amp: 0.13, twist: 0.8, color, ao, trans: 0.12 }, follow)
  const along = plus(pts[2], at(0.5), -1)
  const side = unit(cross(along, out))
  for (const u of [-1, 0, 1]) {
    const w = u + (R() - 0.5) * 0.4
    const more = (R() * 0.34 - Math.abs(u) * 0.08) * 0.9
    const off = (p: V3, a: number, b: number) => plus(plus(p, side, a * w * r), out, b)
    doll.tube([off(at(0.42), 0.45, r * 0.25), off(at(0.74), 0.78, r * 0.32), off(plus(pts[2], along, more), 1.55, (R() - 0.3) * r * 0.9)], (t) => r * 0.4 * (t < 0.6 ? 0.8 + t * 0.3 : (1 - (t - 0.6) / 0.4) * 0.98) + 0.003, {
      ...hair, sides: 4, seg: 3, flat: 0.75, color: (t) => color(0.45 + t * 0.55), ao: (t) => ao(0.4 + t * 0.6), trans: 0.15,
    }, follow)
  }
}
function leg(doll: Doll, s: Side) {
  const [thigh, knee, ankle] = [JOINT.thigh(s), JOINT.knee(s), JOINT.ankle(s)]
  const [upper, shin, foot] = s > 0 ? [B.legL, B.shinL, B.footL] : [B.legR, B.shinR, B.footR]
  const follow: Follow = (_x, y) => {
    const [a, b, c] = [smoothstep(0.9, 0.81, y), smoothstep(0.565, 0.44, y), smoothstep(0.175, 0.105, y)]
    return [[B.hip, 1 - a], [upper, a * (1 - b)], [shin, b * (1 - c)], [foot, b * c]]
  }
  doll.add(join(0.04, rod([thigh[0], 0.9, 0], 0.058, knee, 0.082), rod(knee, 0.082, [ankle[0], 0.17, ankle[2] + 0.004], 0.066)), (x, y) => shade(TROUSERS, (s * (lerp(ankle[0], knee[0], y / knee[1]) - x)) / 0.08, 0.6), { grain: GRAIN.cloth }, follow)

  // 털은 무릎 아래에서 나서 정강이만 따른다: 무릎을 굽혀도 늘어지지 않는다
  const R = rng(s > 0 ? 3 : 4)
  const top = between(knee, ankle, 0.1)
  const bone = (t: number) => between(top, [ankle[0], 0.15, ankle[2] + 0.004], t)
  for (let layer = 0; layer < 3; layer++)
    for (let i = 0; i < 11; i++) {
      const a = (i / 11 + layer * 0.045) * TURN
      const out: V3 = [Math.sin(a), 0, Math.cos(a)]
      const [from, to] = [bone(layer * 0.27), bone(layer * 0.27 + 0.4)]
      const [p, q, r] = [plus(from, out, 0.074), plus(to, out, 0.112), plus(to, out, 0.106)]
      tuft(doll, [[p[0], from[1] + 0.012, p[2]], [q[0], (from[1] + to[1]) / 2, q[2]], [r[0], Math.max(0.095, to[1]), r[2]]], 0.034, out, -s * out[0], R, only(shin))
    }
  for (const y of [0.235, 0.345]) {
    const c = between(knee, ankle, (knee[1] - y) / (knee[1] - ankle[1]))
    doll.tube(Array.from({ length: 13 }, (_, i) => {
      const a = (i / 12) * TURN
      return [c[0] + Math.sin(a) * 0.112, c[1] + Math.sin(a) * 0.014, c[2] + Math.cos(a) * 0.112] as V3
    }), () => 0.012, { sides: 5, seg: 16, grain: GRAIN.plain, color: () => LEATHER }, only(shin))
  }
  doll.add(join(0.05, ball(ankle[0] + s * 0.006, 0.078, 0.082, 0.08, 0.074, 0.14), ball(ankle[0], 0.115, -0.012, 0.074, 0.095, 0.086)), (x, y) => shade(y < 0.028 ? SOLE : SHOE, (s * (ankle[0] - x)) / 0.08, 0.5), { gloss: 0.3 }, only(foot))
}

export function body(): Doll {
  const doll = new Doll(0.022, true)
  garment(doll)
  for (const s of SIDES) {
    arm(doll, s)
    leg(doll, s)
  }
  return doll
}
