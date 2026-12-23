import { B } from '../rig'
import { ball, carve, clamp, GRAIN, lerp, mix, noise, rgb, rng, rod, smoothstep, type Color, type Solid, type V3 } from './clay'
import { between, Doll, dot, free, join, plus, slope, unit, type Follow } from './doll'

/**
 * 이야기꾼의 머리: 얼굴 · 흐트러진 밤색 머리 · 까칠한 턱 · 목. 통째로 한 부품이라 다른 머리로 갈아 끼울 수 있다.
 * 제 자리에서는 머리통의 가운데가 원점이고, 붙일 때 목 위로 옮긴다.
 */

const SIDES = [1, -1] as const
const SKIN = rgb(0xd9a27c)
const DARK = rgb(0x2f1d10)
const LIGHT = rgb(0x7c5836)
const STUBBLE = rgb(0x5a4032)
const LIP = rgb(0xa85c48)
const FOLD = rgb(0x8f5138)
const FLUSH = rgb(0xd07f62)

/** 눈 하나: 가운데의 자리, 반 너비, 기울기, 위아래로 뜬 높이 */
const EYE = { x: 0.056, y: 0.012, w: 0.0265, tilt: -0.06, up: 0.01, low: 0.0092 }
const NOSE = { y: -0.044, z: 0.181 }
const MOUTH = { y: -0.108, w: 0.035 }

const chain = (...p: [x: number, y: number, z: number, r: number][]): Solid => join(0.002, ...p.slice(1).map((q, i) => rod([p[i]![0], p[i]![1], p[i]![2]], p[i]![3], [q[0], q[1], q[2]], q[3])))
const both = (f: (s: number) => Solid) => SIDES.map(f)

const SKULL = ball(0, 0.045, -0.015, 0.142, 0.158, 0.158)
const BONE = carve(
  0.05,
  join(
    0.05,
    SKULL,
    ball(0, -0.055, 0.03, 0.108, 0.118, 0.108),
    ...both((s) => rod([s * 0.094, -0.082, 0], 0.034, [s * 0.034, -0.166, 0.076], 0.026)),
    rod([-0.024, -0.178, 0.084], 0.026, [0.024, -0.178, 0.084], 0.026),
    ball(0, -0.108, 0.082, 0.05, 0.046, 0.056),
    ...both((s) => ball(s * 0.082, -0.026, 0.082, 0.038, 0.026, 0.038)),
  ),
  ...both((s) => ball(s * 0.098, -0.085, 0.112, 0.0248, 0.034, 0.0162)),
)
const BASE = join(
  0.017,
  carve(0.022, BONE, ...both((s) => ball(s * 0.058, 0.016, 0.17, 0.031, 0.021, 0.0268))),
  join(0.014, chain([0, 0.04, 0.14, 0.0157], [0, 0.018, 0.1505, 0.0165], [0, 0.002, 0.1595, 0.0175], [0, -0.018, 0.1692, 0.0173], [0, NOSE.y, 0.179, 0.0205]), ...both((s) => ball(s * 0.0185, -0.048, 0.159, 0.0125, 0.0115, 0.0165))),
  ...both((s) => chain([s * 0.02, 0.051, 0.138, 0.0173], [s * 0.06, 0.06, 0.128, 0.0173], [s * 0.1, 0.053, 0.096, 0.0147])),
  ...both((s) => carve(0.01, ball(s * 0.149, 0, -0.012, 0.018, 0.043, 0.029), ball(s * 0.166, 0.004, -0.006, 0.01, 0.026, 0.016))),
)
/** 바깥에서 가운데로 들어오며 면을 찾는다 */
function hit(s: Solid, from: V3, dir: V3, far: number): V3 {
  let t = far
  for (let i = 0; i < 40; i++) {
    const v = s.d(...plus(from, dir, t))
    t -= v * 0.9
    if (Math.abs(v) < 0.0004) break
  }
  return plus(from, dir, t)
}
const onFace = (x: number, y: number) => hit(BASE, [x, y, 0], [0, 0, 1], 0.26)
const lip = (y: number, wide: number, r: number, bend: number, deep: number) =>
  chain(...[-1, -0.6, -0.2, 0.2, 0.6, 1].map((u): [number, number, number, number] => {
    const [x, yy] = [u * MOUTH.w * wide, y + bend * (1 - u * u) - 0.007 * u * u]
    return [x, yy, onFace(x, yy)[2] + deep, r * (1 - 0.55 * u * u)]
  }))
const LIPS = join(0.001, lip(MOUTH.y + 0.0062, 1, 0.0068, 0.0012, -0.0022), lip(MOUTH.y - 0.0082, 0.82, 0.0084, -0.0016, -0.0024))
const SEAM = lip(MOUTH.y, 1, 0.003, -0.0006, 0.0006)
const FACE = carve(0.004, join(0.008, BASE, LIPS), SEAM)
/** 코 옆에서 입가로 내려오는 주름 */
const FOLDS = both((s) => chain([s * 0.026, NOSE.y - 0.002, 0.155, 0.001], [s * 0.044, -0.082, 0.14, 0.001], [s * 0.051, -0.112, 0.115, 0.001]))

/** 머리털이 나기 시작하는 높이: 이마 · 관자놀이 · 귀 위 · 뒷덜미 */
function hairline(x: number, z: number) {
  const a = Math.abs(Math.atan2(x, z + 0.015))
  if (a < 1.02) return lerp(0.128 - 0.005 * Math.exp(-((a / 0.16) ** 2)) + 0.004 * Math.sin(a * 9), 0.098, smoothstep(0.45, 1.02, a))
  if (a < 1.42) return lerp(0.098, -0.012, smoothstep(1.02, 1.16, a))
  return a < 1.86 ? 0.046 : lerp(-0.02, -0.105, smoothstep(1.86, 2.3, a))
}

function skin(x: number, y: number, z: number): Color {
  let c = SKIN
  if (z > 0.05)
    for (const s of SIDES) {
      const u = (x - s * EYE.x) / EYE.w
      const v = y - EYE.y - EYE.tilt * (x - s * EYE.x) * s
      const open = Math.max(0, 1 - u * u)
      const [up, low] = [EYE.up * open ** 0.75, -EYE.low * open ** 0.9]
      if (open > 0 && v < up && v > low) {
        const r = Math.hypot(x - s * EYE.x + 0.005, v - 0.0008)
        if (r < 0.0112) return mix(rgb(0x0b0807), rgb(0x3d2a1b), smoothstep(0.0045, 0.006, r))
        return mix(rgb(0xcfc4b4), rgb(0x7d6a5c), smoothstep(up - 0.006, up, v) * 0.8 + Math.abs(u) ** 4 * 0.4)
      }
      // 눈두덩의 그늘
      const d = Math.hypot(u / 1.45, (v - 0.004) / 0.024)
      if (d < 1) c = mix(c, rgb(0x7c4530), (1 - d) * 0.84)
    }
  const lips = z > 0.08 ? clamp(1 - Math.max(0, LIPS.d(x, y, z)) / 0.0035) : 0
  if (z > 0.08) {
    if (SEAM.d(x, y, z) < 0.0014) return rgb(0x6b3226)
    c = mix(c, LIP, 0.75 * lips)
    c = mix(c, FOLD, clamp(1 - Math.min(FOLDS[0]!.d(x, y, z), FOLDS[1]!.d(x, y, z)) / 0.01) * 0.45)
  }
  c = c.map((v) => v * (0.9 + 0.18 * noise(x * 26, y * 26, z * 26, 9)))
  if (y > 0.02 && Math.abs(x) < 0.141) c = mix(c, mix(DARK, LIGHT, 0.25), smoothstep(-0.016, 0.002, y - hairline(x, z) + 0.01 * (noise(x * 70, y * 70, z * 70, 6) - 0.3)) * 0.85)
  // 며칠 깎지 않은 턱
  const cheek = y - lerp(-0.088, 0, smoothstep(0.55, 1.3, Math.abs(Math.atan2(x, z))) ** 1.5)
  const jaw = clamp(-cheek * 26) * clamp(z * 8 + 0.6) * (y > -0.2 ? 1 : 0) * (1 - lips)
  c = mix(c, STUBBLE, jaw * 0.75 * (0.5 + 0.26 * noise(x * 60, y * 60, z * 60, 8)))
  return mix(c, FLUSH, clamp(1 - Math.hypot(x, y - NOSE.y, z - NOSE.z - 0.01) * 14) * 0.45 + clamp(1 - Math.hypot(Math.abs(x) - 0.15, y - 0.01, z + 0.01) * 18) * 0.4)
}

/** 머리통을 타고 흐르는 머리털 한 가닥 */
function lock(hair: Doll, from: V3, flow: (t: number) => V3, long: number, r: number, R: () => number, follow: Follow) {
  const n = 7
  const pts: V3[] = []
  let p = from
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const out = slope(SKULL, p)
    const lift = 0.005 + 0.02 * Math.sin(clamp(t * 1.5) * 1.57) + 0.01 * t
    const gap = lift - SKULL.d(...p)
    const stuck = t < 0.7
    p = plus(p, out, gap > 0 ? gap : stuck ? gap * 0.7 : 0)
    pts.push(p)
    const f = unit(flow(t))
    p = plus(p, unit(plus(f, out, stuck ? -dot(f, out) : 0)), long / n)
  }
  // 가닥마다의 차이는 작게, 정수리와 뒷덜미의 차이는 크게: 멀리서 한 덩어리로 읽힌다
  const bright = (0.92 + R() * 0.16) * lerp(0.74, 1.12, smoothstep(-0.08, 0.2, from[1]))
  hair.tube(pts, (t) => r * (t < 0.25 ? 0.7 + t * 1.2 : Math.max(0.05, 1 - ((t - 0.25) / 0.75) ** 1.7)), {
    sides: 5, seg: 6, flat: 0.6, out: slope(SKULL, from), grain: GRAIN.plain, gloss: 0.35, color: (t) => mix(DARK, LIGHT, 0.34 + t * 0.3).map((v) => v * bright), ao: (t) => 0.76 + 0.24 * clamp(t * 1.6),
  }, follow)
}

const whole: Follow = () => [[B.head, 1]]
export function head(): Doll {
  const h = new Doll(0.0085)
  h.add(join(0.016, FACE, rod([0, -0.1, -0.02], 0.075, [0, -0.27, -0.075], 0.08)), skin, { trans: 0.25, gloss: 0.15 }, whole)
  // 눈썹과 속눈썹의 선
  for (const s of SIDES) {
    const along = (a: number, b: number, y: (t: number) => number, off: number) => [0, 0.25, 0.5, 0.75, 1].map((t): V3 => plus(onFace(s * lerp(a, b, t), y(t)), [0, 0, 1], off))
    h.tube(along(0.022, 0.098, (t) => (t < 0.6 ? lerp(0.058, 0.065, smoothstep(0, 0.6, t)) : lerp(0.065, 0.052, smoothstep(0.6, 1.05, t))), 0.002), (t) => 0.0062 * Math.sin(Math.PI * clamp(0.2 + t * 0.75)) ** 0.6, { sides: 5, seg: 8, flat: 0.6, out: [0, 0, 1], grain: GRAIN.plain, color: () => mix(DARK, LIGHT, 0.12), gloss: 0.15 }, whole)
    h.tube(along(EYE.x - EYE.w, EYE.x + EYE.w, (t) => EYE.y + EYE.tilt * (t - 0.5) * 2 * EYE.w + EYE.up * Math.max(0, 1 - (t * 2 - 1) ** 2) ** 0.75, 0.0006), (t) => 0.0026 * (0.55 + 0.45 * Math.sin(t * Math.PI)), { sides: 4, seg: 6, grain: GRAIN.plain, color: () => rgb(0x1d110b), gloss: 0.1 }, whole)
  }

  // 머리털: 바탕 한 겹 위에 가닥을 눕힌다. 앞으로 흘러내리고 오른쪽으로 조금 쏠린다
  const hair = new Doll(0.0085)
  hair.add(
    free((x, y, z) => Math.max(SKULL.d(x, y, z) - 0.007, (hairline(x, z) - y + 0.012 * (noise(x * 90, y * 90, z * 90, 3) - 0.5)) * 0.55, -SKULL.d(x, y, z) - 0.03) * 0.8, [-0.18, -0.13, -0.2, 0.18, 0.225, 0.18]),
    () => mix(DARK, LIGHT, 0.24),
    { cell: 0.011, gloss: 0.2 },
    whole,
  )
  const R = rng(22)
  const count = 330
  for (let i = 0; i < count; i++) {
    const turn = i * 2.39996 + R() * 0.3
    const up = 1 - ((i + 0.5) / count) * 1.62
    const flat = Math.sqrt(Math.max(0, 1 - up * up))
    const dir: V3 = [Math.sin(turn) * flat, up, Math.cos(turn) * flat]
    const root = hit(SKULL, [0, 0.045, -0.015], dir, 0.24)
    if (root[1] <= hairline(root[0], root[2])) continue
    const stray = (R() - 0.5) * 0.5
    lock(hair, root, (t) => [dir[0] * 0.8 + 0.34 + stray + 0.25 * Math.sin(t * 5 + root[1] * 40), -0.55 * (1 - dir[1]) - 0.12 - t * 0.35, dir[2] * 0.8 + (dir[2] > -0.2 ? 0.3 : -0.2) - stray * 0.5], (dir[2] > 0.3 ? 0.062 : 0.078) + R() * 0.028, 0.0135 + R() * 0.004, R, whole)
  }

  // 빛은 가닥보다 머리통의 둥근 면을 따라 받는다: 가닥마다 반짝이면 놀 때의 크기에서 자글거린다
  const mane = hair.bake()
  for (let i = 0; i < mane.pos.length; i += 3) {
    const [side, out] = [[...mane.nor.subarray(i, i + 3)] as V3, slope(SKULL, [...mane.pos.subarray(i, i + 3)] as V3)]
    mane.nor.set(unit(between(side, out, 0.7)), i)
  }

  // 목은 옷깃 속까지 이어지고, 거기서 가슴을 따른다
  const doll = new Doll(0.01)
  for (const part of [h.bake(), mane])
    doll.attach(part, [0, 1.778, 0.08], [0, 0, 0], 0.99, (_x, y) => {
      const k = smoothstep(1.5, 1.605, y)
      return [[B.chest, 1 - k], [B.head, k]]
    })
  return doll
}
