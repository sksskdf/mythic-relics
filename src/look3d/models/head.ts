import { B } from '../rig'
import { ball, carve, clamp, each, GRAIN, lerp, measure, mix, noise, rgb, rng, rod, slopes, smoothstep, spots, type Color, type Solid, type V3 } from './clay'
import { between, Doll, dot, free, join, plus, slope, unit, within, type Follow, type Rigged } from './doll'

/**
 * 이야기꾼의 머리: 얼굴 · 머리털 · 수염 · 목. 통째로 한 부품이라 갈아 끼울 수 있다. 여덟 사람의 생김새는 heads.ts 에 있다.
 * 제 자리에서는 머리통의 가운데가 원점이고(앞이 +z, 왼쪽이 +x), 붙일 때 목 위로 옮긴다.
 */

/** 한 사람의 생김새 (미터, 곱하는 값은 1이 보통) */
export interface Look {
  /** 머리통과 가운데 얼굴의 너비 (곱) */
  skull?: number
  mid?: number
  /** 광대 [x, y, 크기 곱]와 그 아래 볼이 팬 정도 */
  cheek: V3
  hollow: number
  /** 턱의 모서리 [x, y]와 턱끝 [반 너비, y, z] */
  jaw: [number, number]
  chin: V3
  /** 눈썹뼈 [y, 굵기 곱] */
  ridge: [number, number]
  /** 코: 콧대가 시작하는 z, 코끝의 y · z · 굵기, 콧대의 굵기와 혹, 콧방울의 너비(곱), 옆으로 휜 정도 */
  nose: { top?: number; y: number; z: number; tip: number; r?: number; bump: number; wings?: number; skew?: number }
  /** 눈: 가운데의 x, 반 너비, 위아래로 뜬 높이, 기울기, 눈두덩의 그늘, 눈동자의 색 */
  eye: { x?: number; w?: number; up: number; low: number; tilt: number; shade: number; iris?: number }
  /** 눈썹의 높이 셋(안 · 가운데 · 밖), 안쪽 끝의 x, 굵기 곱 */
  brow: { in: number; mid: number; out: number; from?: number; thick: number; color?: number }
  /** 입: 높이, 반 너비, 입꼬리, 윗입술과 아랫입술의 굵기(곱) */
  mouth: { y?: number; w: number; bend?: number; up?: number; low?: number }
  /** 까칠한 턱의 짙기 */
  stubble: number
  /** 머리털의 짙은 색과 밝은 색 */
  dark: number
  light: number
  /** 이마 가운데에서 머리털이 나기 시작하는 높이 */
  front: number
  beard?: boolean
  /** 크게 볼 때 그 자리의 숱 (0~1). deep 은 머리털이 나는 금에서 안으로 든 만큼 */
  cover?: (deep: number, x: number, z: number) => number
  hair: (comb: Comb) => void
}

/** 얼마나 곱게 빚나 */
export interface Grade {
  /** 살을 뽑는 칸과 머리털 바탕을 뽑는 칸 */
  cell: number
  base: number
  /** 머리털 뿌리의 수와 가닥의 굵기 (곱) */
  many: number
  thick: number
  /** 관 하나의 옆면 수와 마디 수 (곱) */
  sides: number
  seg: number
  /** 가닥마다의 밝기 차이, 뿌리의 그늘, 뿌리의 색과 끝까지 밝아지는 폭 */
  vary: number
  root: number
  tone: [number, number]
  /** 가닥 밑에 깐 바탕의 색 */
  under: number
  /** 빛을 가닥이 아니라 머리통의 둥근 면을 따라 받는 정도 */
  round: number
  /** 크게 볼 때만 하는 일 */
  close?: Close
}
type OnFace = (x: number, y: number) => V3
/** 크게 볼 때만 하는 일 (closeup.ts) */
export interface Close {
  /** 두 귀 */
  ears: (wide: number) => Solid[]
  /** 두 눈알의 가운데 */
  orbs: (l: Look, onFace: OnFace) => V3[]
  /** 눈꺼풀을 덮은 살 */
  lids: (l: Look, face: Solid, orbs: V3[]) => Solid
  /** 눈알과 속눈썹 */
  eyes: (l: Look, orbs: V3[], lidded: Solid) => Rigged
  /** 살의 색에 더 얹는 것 */
  tint: (l: Look, s: Pick<Shape, 'aboveBeard' | 'lips'>, arch: (t: number) => number, hair: Color) => (c: Color, x: number, y: number, z: number) => Color
  /** 한 올씩 난 눈썹. arch 는 안쪽 끝(0)에서 바깥 끝(1)까지의 높이 */
  brow: (h: Doll, l: Look, onFace: OnFace, arch: (t: number) => number, color: Color) => void
  /** 한 올씩 난 수염 */
  beard: (h: Doll, l: Look, s: Shape) => void
  /** 다발 하나의 겉을 덮는 가는 털 */
  strands: (hair: Doll, pts: V3[], r: (t: number) => number, o: { flat: number; up: (p: V3) => V3; color: (t: number) => Color; R: () => number; follow: Follow }) => void
}
/** 놀 때: 키가 화소 칠팔십이다. 가닥마다 반짝이면 자글거리므로 성기게 심고 차이를 누른다 */
const PLAY: Grade = { cell: 0.0085, base: 0.011, many: 1, thick: 1, sides: 5, seg: 1, vary: 0.08, root: 0.76, tone: [0.34, 0.3], under: 0.4, round: 0.7 }

export const SIDES = [1, -1] as const
const SKIN = rgb(0xd9a27c)
const STUBBLE = rgb(0x5a4032)
const LIP = rgb(0xa85c48)
const FOLD = rgb(0x8f5138)
const FLUSH = rgb(0xd07f62)
export const EYE_Y = 0.012

/** 옆으로 이만큼씩(라디안) 돌아가며 머리털이 나는 금을 찾는다 */
const NEAR = Array.from({ length: 28 }, (_, i) => (i + 1) * 0.018)

const chain = (...p: [x: number, y: number, z: number, r: number][]): Solid => join(0.002, ...p.slice(1).map((q, i) => rod([p[i]![0], p[i]![1], p[i]![2]], p[i]![3], [q[0], q[1], q[2]], q[3])))
const both = (f: (s: number) => Solid) => SIDES.map(f)

/** 바깥에서 가운데로 들어오며 면을 찾는다 */
export function hit(s: Solid, from: V3, dir: V3, far: number): V3 {
  let t = far
  for (let i = 0; i < 40; i++) {
    const v = s.d(...plus(from, dir, t))
    t -= v * 0.9
    if (Math.abs(v) < 0.0004) break
  }
  return plus(from, dir, t)
}

/** 생김새의 숫자로 빚은 덩어리들 */
function sculpt(l: Look, close?: Close) {
  const { skull: wide = 1, mid = 1, nose } = l
  const [eyeX, mouthY] = [l.eye.x ?? 0.056, l.mouth.y ?? -0.108]
  const { top = 0.14, r = 0.0165, wings = 1, skew = 0 } = nose
  const skull = ball(0, 0.045, -0.015, 0.142 * wide, 0.158, 0.158)
  const [chinW, chinY, chinZ] = l.chin
  const bone = carve(
    0.05,
    join(
      0.05,
      skull,
      ball(0, -0.055, 0.03, 0.108 * mid, 0.118, 0.108),
      ...both((s) => rod([s * l.jaw[0], l.jaw[1], 0], 0.034, [s * chinW, chinY + 0.012, chinZ], 0.026)),
      rod([-chinW * 0.7, chinY, chinZ + 0.008], 0.026, [chinW * 0.7, chinY, chinZ + 0.008], 0.026),
      close ? ball(0, -0.108, 0.076, 0.06, 0.046, 0.058) : ball(0, -0.108, 0.082, 0.05, 0.046, 0.056),
      ...both((s) => ball(s * l.cheek[0], l.cheek[1], 0.082, 0.038 * l.cheek[2], 0.026 * l.cheek[2], 0.038 * l.cheek[2])),
      // 크게 볼 때는 볼을 조금 메운다: 놀 때의 골이 그대로면 여윈 얼굴로 보인다
      ...(close ? both((s) => ball(s * 0.066, -0.082, 0.062, 0.036, 0.036, 0.036 - 0.008 * l.hollow)) : []),
    ),
    ...both((s) => ball(s * 0.098, -0.085, close ? 0.134 : 0.112, 0.022 + 0.008 * l.hollow, 0.034, 0.012 + 0.012 * l.hollow)),
  )
  /** 콧대의 한 점 */
  const bridge = (y: number, thick: number): [number, number, number, number] => [
    skew * clamp((0.02 - y) * 14),
    y,
    lerp(top, nose.z, clamp((0.035 - y) / (0.035 - nose.y))) + nose.bump * Math.exp(-(((y - 0.004) / 0.018) ** 2)),
    r * thick,
  ]
  const [ridgeY, ridgeK] = l.ridge
  const base = join(
    0.017,
    carve(0.022, bone, ...both((s) => ball(s * (eyeX + 0.002), EYE_Y + 0.004, 0.17, 0.031, 0.021, 0.022 + 0.006 * l.eye.shade))),
    join(0.014, chain(bridge(0.04, 0.95), bridge(0.018, 1), bridge(0.002, 1.06), bridge(-0.018, 1.05), [skew * 0.7, nose.y, nose.z - 0.002, nose.tip]), ...both((s) => ball(s * 0.0185 * wings + skew * 0.7, nose.y - 0.004, nose.z - 0.022, 0.0125 * wings, 0.0115, 0.0165))),
    ...both((s) => chain([s * 0.02, ridgeY, 0.138, 0.0165 * ridgeK], [s * 0.06, ridgeY + 0.009, 0.128, 0.0165 * ridgeK], close ? [s * 0.094, ridgeY - 0.001, 0.086, 0.004] : [s * 0.1, ridgeY + 0.002, 0.096, 0.014 * ridgeK])),
    ...(close?.ears(wide) ?? both((s) => carve(0.01, ball(s * (0.146 * wide + 0.003), 0, -0.012, 0.018, 0.043, 0.029), ball(s * (0.146 * wide + 0.02), 0.004, -0.006, 0.01, 0.026, 0.016)))),
  )
  const onFace = (x: number, y: number) => hit(base, [x, y, 0], [0, 0, 1], 0.26)
  const { bend = -0.002, up = 1, low = 1 } = l.mouth
  // 크게 보면 놀 때의 너비는 오므린 입으로 보인다
  const w = l.mouth.w * (close ? 1.13 : 1)
  const lip = (y: number, k: number, thick: number, bow: number, deep: number) =>
    chain(...[-1, -0.6, -0.2, 0.2, 0.6, 1].map((u): [number, number, number, number] => {
      const [x, yy] = [u * w * k, y + bow * (1 - u * u) + (bend - (close ? 0.0015 : 0.005)) * u * u]
      return [x, yy, onFace(x, yy)[2] + deep, thick * (1 - 0.55 * u * u)]
    }))
  const lips = join(0.001, lip(mouthY + 0.0062, 1, 0.0068 * up, 0.0012, -0.0022), lip(mouthY - 0.0082, 0.82, 0.0084 * low, -0.0016, -0.0024))
  // 크게 보면 놀 때의 굵기로 그은 금은 벌린 입으로 보인다
  const seam = lip(mouthY, 1, close ? 0.0013 : 0.003, -0.0006, (close ? 0.0032 : 0.0006) + 0.0075 * Math.max(0, low - 1))
  const orbs = close?.orbs(l, onFace) ?? []
  const plain = carve(close ? 0.0025 : 0.004, join(0.008, base, lips), seam)
  const face = close ? close.lids(l, plain, orbs) : plain
  return {
    skull, onFace, lips, seam, face, orbs,
    /** 목까지 */
    whole: join(0.016, face, rod([0, -0.1, -0.02], 0.075, [0, -0.27, -0.075], 0.08)),
    /** 코 옆에서 입가로 내려오는 주름 */
    folds: both((s) => chain([s * 0.026, nose.y - 0.002, 0.155, 0.001], [s * 0.044, -0.082, 0.14, 0.001], [s * (w + 0.016), mouthY - 0.004, 0.115, 0.001])),
    /** 머리털이 나기 시작하는 높이: 이마 · 관자놀이 · 귀 위 · 뒷덜미 */
    hairline(x: number, z: number) {
      const a = Math.abs(Math.atan2(x, z + 0.015))
      if (a < 1.02) return lerp(l.front - 0.005 * Math.exp(-((a / 0.16) ** 2)) + 0.004 * Math.sin(a * 9), l.front - 0.03, smoothstep(0.45, 1.02, a))
      if (a < 1.42) return lerp(l.front - 0.03, -0.012, smoothstep(1.02, 1.16, a))
      return a < 1.86 ? 0.046 : lerp(-0.02, -0.105, smoothstep(1.86, 2.3, a))
    },
    /** 머리털이 나는 금에서 안으로 든 만큼: 금이 곧게 선 관자놀이에서는 옆으로도 잰다 */
    inside(x: number, y: number, z: number) {
      const above = y - this.hairline(x, z)
      const turned = (a: number) => y < this.hairline(x * Math.cos(a) + (z + 0.015) * Math.sin(a), (z + 0.015) * Math.cos(a) - x * Math.sin(a) - 0.015)
      const near = above > 0 ? NEAR.find((a) => turned(a) || turned(-a)) : undefined
      return near === undefined ? above : Math.min(above, near * 0.15)
    },
    /** 수염이 나는 데에서 위로 벗어난 만큼 */
    aboveBeard: (x: number, y: number, z: number) => y - lerp(-0.088, 0, smoothstep(0.55, 1.3, Math.abs(Math.atan2(x, z))) ** 1.5),
  }
}
type Shape = ReturnType<typeof sculpt>
/** 눈썹의 높이: 안쪽 끝(0)에서 바깥 끝(1)까지 */
const archOf = ({ brow }: Look) => (t: number) => (t < 0.6 ? lerp(brow.in, brow.mid, smoothstep(0, 0.6, t)) : lerp(brow.mid, brow.out, smoothstep(0.6, 1.05, t)))

function skin(l: Look, s: Shape, g: Grade) {
  const [DARK, LIGHT] = [rgb(l.dark), rgb(l.light)]
  const SCALP = mix(DARK, LIGHT, Math.max(0.25, g.under))
  const { x: eyeX = 0.056, w: eyeW = 0.0265, tilt, up: open, low: under, shade, iris = 0x3d2a1b } = l.eye
  const [IRIS, WHITE, LID, SHADOW, PUPIL, SEAM] = [rgb(iris), rgb(0xcfc4b4), rgb(0x7d6a5c), rgb(0x7c4530), rgb(0x0b0807), rgb(0x6b3226)]
  const SHAVEN = l.beard ? mix(DARK, LIGHT, 0.2) : STUBBLE
  const more = g.close?.tint(l, s, archOf(l), mix(DARK, LIGHT, 0.12))
  // 입술과 주름은 그 둘레에서만 잰다
  const [atLips, atSeam, atFolds] = [within(s.lips, 0.0035), within(s.seam, more ? 0.0028 : 0.0014), s.folds.map((f) => within(f, 0.01))]
  return (x: number, y: number, z: number): Color => {
    let c = SKIN
    if (z > 0.05)
      for (const side of SIDES) {
        const u = (x - side * eyeX) / eyeW
        const v = y - EYE_Y - tilt * (x - side * eyeX) * side
        const wide = Math.max(0, 1 - u * u)
        const [up, low] = [open * wide ** 0.75, -under * wide ** 0.9]
        if (!g.close && wide > 0 && v < up && v > low) {
          const r = Math.hypot(x - side * eyeX + 0.005, v - 0.0008)
          if (r < 0.0112) return mix(PUPIL, IRIS, smoothstep(0.0045, 0.006, r))
          return mix(WHITE, LID, smoothstep(up - 0.006, up, v) * 0.8 + Math.abs(u) ** 4 * 0.4)
        }
        // 눈두덩의 그늘
        const d = Math.hypot(u / 1.45, (v - 0.004) / 0.024)
        if (d < 1) c = mix(c, SHADOW, (1 - d) * 1.05 * shade)
      }
    const lips = z > 0.08 && atLips(x, y, z) ? clamp(1 - Math.max(0, s.lips.d(x, y, z)) / 0.0035) : 0
    if (z > 0.08) {
      const shut = atSeam(x, y, z) ? s.seam.d(x, y, z) : 1
      if (!more && shut < 0.0014) return SEAM
      if (lips) c = mix(c, LIP, (more ? 0.5 : 0.75) * lips)
      if (more) c = mix(c, SEAM, smoothstep(0.0028, 0, shut) * 0.9)
      const side = x > 0 ? 0 : 1
      if (atFolds[side]!(x, y, z)) c = mix(c, FOLD, clamp(1 - s.folds[side]!.d(x, y, z) / 0.01) * (more ? 0.25 : 0.45))
    }
    c = c.map((v) => v * (0.9 + 0.18 * noise(x * 26, y * 26, z * 26, 9)))
    // 머리털 밑의 살도 털의 색이다. 뒷덜미에서는 목이 머리통보다 불러 바탕이 살 밑에 묻힌다. 귀는 비운다
    if (z < -0.05 || (y > 0.02 && (Math.abs(x) < 0.141 || (more && s.skull.d(x, y, z) < 0.003 + 0.014 * smoothstep(0.046, 0.06, y))))) c = mix(c, SCALP, more ? soak(coverOf(l, s, x, y, z)) : smoothstep(-0.016, 0.002, y - s.hairline(x, z) + 0.01 * (noise(x * 70, y * 70, z * 70, 6) - 0.3)) * 0.85)
    // 크게 볼 때 귀와 머리통이 만나는 골은 그늘이다: 살빛이 비치면 머리털 사이의 허연 티로 보인다
    if (more && Math.abs(x) > 0.13) c = mix(c, SCALP, 0.9 * smoothstep(0.015, 0.006, s.skull.d(x, y, z)) * smoothstep(0.026, 0.04, y) * smoothstep(0.03, 0.015, z))
    // 며칠 깎지 않은 턱. 수염을 기르면 그 밑의 살도 수염의 색이다
    const jaw = clamp(-s.aboveBeard(x, y, z) * 26) * clamp(z * 8 + 0.6) * (more ? smoothstep(-0.25, -0.2, y) : y > -0.2 ? 1 : 0) * (1 - lips)
    c = mix(c, SHAVEN, jaw * l.stubble * (l.beard ? 0.85 : 0.5 + 0.26 * noise(x * 60, y * 60, z * 60, 8)) * (more ? 0.55 : 1))
    if (more) c = more(c, x, y, z)
    return mix(c, FLUSH, clamp(1 - Math.hypot(x, y - l.nose.y, z - l.nose.z - 0.01) * 14) * 0.45 + clamp(1 - Math.hypot(Math.abs(x) - 0.15, y - 0.01, z + 0.01) * 18) * 0.4)
  }
}

// ===== 머리털 =====
/** 흐르는 쪽. t 는 뿌리에서 끝까지(0~1), p 는 지금 자리 */
export type Flow = (t: number, p: V3) => V3
export interface LockOpt {
  /** 머리통에서 뜨는 높이 */
  lift?: (t: number) => number
  /** 여기(0~1)까지 머리통에 붙어 흐르고 그 뒤로는 떨어진다 */
  stick?: number
  /** 이 높이 위에서는 붙어 흐르고, 아래로는 떨어진다 (긴 머리) */
  fall?: number
  /** 끝의 굵기 (곱) */
  tip?: number
  sides?: number
  seg?: number
  flat?: number
  /** 얼굴과 목까지 피해 흐른다 (머리통 아래로 내려오는 가닥) */
  long?: boolean
  /** 밝기 (곱). 없으면 뿌리의 높이를 따른다 */
  bright?: number
  /** 크게 볼 때 가는 뿌리가 제 굵기가 되는 자리 (0~1) */
  sprout?: number
}
/** 머리털을 빗는 손. 얼굴마다의 hair 가 이것을 받아 제 머리를 심는다 */
export interface Comb {
  R: () => number
  /** 머리털이 나는 데에 고르게 흩은 뿌리들. dir 은 머리통의 가운데에서 그 뿌리 쪽 */
  roots: (count: number, each: (root: V3, dir: V3) => void) => void
  /** 가운데에서 dir 쪽의 뿌리 하나 */
  root: (dir: V3) => V3
  /** 머리털이 나는 금에서 안으로 든 만큼 */
  above: (p: V3) => number
  /** 뿌리에서 머리통을 타고 흐르는 한 가닥 */
  lock: (root: V3, flow: Flow, long: number, r: number, o?: LockOpt) => void
  /** 지나는 자리를 바로 적은 가닥 */
  strand: (pts: V3[], r: (t: number) => number, o?: LockOpt) => void
  /** 뿌리에서 to 쪽으로 비스듬히 선 짧은 털 */
  fuzz: (count: number, long: number, r: number, to: (root: V3) => V3) => void
  skull: Solid
  /** 귀까지 붙은 얼굴의 살 */
  face: Solid
}

const coverOf = (l: Look, s: Shape, x: number, y: number, z: number) => (l.cover ?? ((deep) => smoothstep(0, 0.026, deep)))(s.inside(x, y, z), x, z)
/** 크게 볼 때 머리털의 색이 밑의 살에 스민 만큼: 바탕이 살 위로 솟는 자리(0.4)에서는 둘의 색이 같다 */
const soak = (cover: number) => 0.85 * smoothstep(0, 0.35, cover) + 0.13 * smoothstep(0.28, 0.4, cover)
const MIDDLE: V3 = [0, 0.045, -0.015]
/** 정수리는 밝고 뒷덜미는 어둡다: 멀리서 한 덩어리로 읽힌다 */
const crown = (y: number) => lerp(0.74, 1.12, smoothstep(-0.08, 0.2, y))
const whole: Follow = () => [[B.head, 1]]

function combing(hair: Doll, l: Look, s: Shape, g: Grade): Comb {
  const [DARK, LIGHT] = [rgb(l.dark), rgb(l.light)]
  const R = rng(22)
  const fuzzy = rng(23)
  const root = (dir: V3) => hit(s.skull, MIDDLE, unit(dir), 0.24)
  const tube = (from: V3, pts: V3[], r: (t: number) => number, o: LockOpt) => {
    const bright = (1 - g.vary + R() * g.vary * 2) * (o.bright ?? crown(from[1]))
    const [flat, size, tone] = [o.flat ?? 0.6, (t: number) => r(t) * g.thick, (t: number) => mix(DARK, LIGHT, g.tone[0] + t * g.tone[1]).map((v) => v * bright)]
    // 가는 털로 덮은 다발은 털 사이로 비치는 그늘이다
    const covered = g.close && size(0.35) > 0.004
    if (covered) g.close!.strands(hair, pts, size, { flat, up: (p) => slope(s.skull, p), color: tone, R: fuzzy, follow: whole })
    // 크게 볼 때는 뿌리가 가늘게 솟는다: 굵기가 그대로면 칼로 자른 단면이 나는 금에 늘어선다
    const sprout = (t: number) => (g.close ? smoothstep(-0.04, o.sprout ?? (covered ? 0.3 : 0.4), t) : 1)
    hair.tube(pts, covered ? (t) => size(t) * 0.92 * sprout(t) : (t) => size(t) * sprout(t), {
      sides: Math.min(g.sides, o.sides ?? g.sides), seg: (o.seg ?? 6) * g.seg, flat, out: slope(s.skull, from), grain: GRAIN.plain, gloss: 0.35, color: covered ? (t) => tone(t).map((v) => v * 0.5) : tone, ao: (t) => lerp(g.root, 1, clamp(t * 1.6)),
    }, whole)
  }
  const roots: Comb['roots'] = (of, each) => {
    const count = Math.round(of * g.many)
    for (let i = 0; i < count; i++) {
      const turn = i * 2.39996 + R() * 0.3
      const up = 1 - ((i + 0.5) / count) * 1.62
      const flat = Math.sqrt(Math.max(0, 1 - up * up))
      const dir: V3 = [Math.sin(turn) * flat, up, Math.cos(turn) * flat]
      const p = root(dir)
      if (p[1] > s.hairline(p[0], p[2])) each(p, dir)
    }
  }
  const fuzz: Comb['fuzz'] = (count, long, r, to) =>
    roots(count, (p) => {
      const [out, f, l] = [slope(s.skull, p), unit(to(p)), long * (0.7 + R() * 0.6)]
      tube(p, [plus(p, out, 0.004), plus(plus(p, out, 0.004 + 0.55 * l), f, 0.5 * l), plus(plus(p, out, 0.004 + 0.65 * l), f, 1.1 * l)], (t) => r * (1 - t * 0.8), { sides: 5, seg: 2, flat: 1 })
    })
  return {
    R, root, roots, fuzz, skull: s.skull, face: s.face, above: (p) => s.inside(...p),
    lock(from, flow, long, r, o = {}) {
      const { lift = (t) => 0.005 + 0.02 * Math.sin(clamp(t * 1.5) * 1.57) + 0.01 * t, stick = 0.7, tip = 0.05 } = o
      const under = o.long ? s.whole : s.skull
      const n = o.long ? 9 : 7
      const pts: V3[] = []
      let p = from
      for (let i = 0; i <= n; i++) {
        const t = i / n
        const out = slope(under, p)
        const gap = lift(t) - under.d(...p)
        const stuck = o.fall === undefined ? t < stick : p[1] > o.fall
        p = plus(p, out, gap > 0 ? gap : stuck ? gap * 0.7 : 0)
        pts.push(p)
        const f = unit(flow(t, p))
        p = plus(p, unit(plus(f, out, stuck ? -dot(f, out) : 0)), long / n)
      }
      tube(from, pts, (t) => r * (t < 0.25 ? 0.7 + t * 1.2 : Math.max(tip, 1 - ((t - 0.25) / 0.75) ** 1.7)), o)
    },
    strand: (pts, r, o = {}) => tube(pts[0]!, pts, r, o),
  }
}

/** 수염: 볼 아래와 턱과 코 밑에 짧은 다발을 아래로 눕힌다. 다발이 성기므로 바탕 한 겹을 깐다 */
function beard(h: Doll, l: Look, s: Shape) {
  const [DARK, LIGHT] = [rgb(l.dark), rgb(l.light)]
  const [noseY, mouthY] = [l.nose.y, l.mouth.y ?? -0.108]
  /** 코 밑에서 벗어난 만큼, 그리고 수염이 나는 데에서 벗어난 만큼. 입술은 비운다 */
  const lipward = (x: number, y: number) => Math.max(Math.abs(x) - 0.046, y - noseY + 0.014, mouthY + 0.008 - y)
  const away = (x: number, y: number, z: number) => Math.max(Math.min(Math.max(s.aboveBeard(x, y, z), -0.2 - y), z > 0.09 ? lipward(x, y) : 1), 0.0035 - s.lips.d(x, y, z), 0.1 - z - 0.9 * Math.abs(x), Math.abs(x) - 0.138)
  /** 얼굴에서 d 만큼 뜬 자리 */
  const under = (d: number, x: number, y: number, z: number) => {
    const shell = Math.max(d - 0.006, -d - 0.02)
    return (shell > 0.012 ? shell : Math.max(shell, away(x, y, z) * 0.6)) * 0.8
  }
  h.add(
    free((x, y, z) => under(s.face.d(x, y, z), x, y, z), [-0.15, -0.235, -0.03, 0.15, 0.01, 0.2], (at, out) => {
      each(s.face, at, out)
      for (let i = 0; i < at.n; i++) out[i] = under(out[i]!, at.x[i]!, at.y[i]!, at.z[i]!)
    }),
    () => mix(DARK, LIGHT, 0.4),
    { gloss: 0.15 },
    whole,
  )
  const R = rng(9)
  const from: V3 = [0, -0.085, 0.01]
  for (let i = 0; i < 420; i++) {
    // 넷에 하나는 코 밑에 심는다
    const [turn, up] = [R() * 3.5 - 1.75, R() * 1.25 - 1]
    const flat = Math.sqrt(1 - up * up)
    const p = hit(s.face, from, i % 4 ? [Math.sin(turn) * flat, up, Math.cos(turn) * flat] : unit([(R() - 0.5) * 0.1, lerp(mouthY + 0.008, noseY - 0.012, R()) - from[1], 0.135]), 0.24)
    if (away(...p) > -0.002) continue
    const out = slope(s.face, p)
    if (out[1] > 0.9) continue
    const down = unit(lipward(p[0], p[1]) < 0 && p[2] > 0.09 ? [Math.sign(p[0]) * 0.9, -0.7, 0.1] : [p[0] * 2, -1, 0.15])
    // 턱 밑은 짧다: 고개를 숙이면 앞섶에 닿는다
    const [long, bright] = [0.018 * (0.7 + R() * 0.6) * (i % 4 ? 1 : 0.8) * smoothstep(-0.215, -0.17, p[1]), 1 + (R() - 0.5) * 0.25]
    h.tube([plus(p, out, -0.002), plus(plus(p, out, 0.008), down, long * 0.5), plus(plus(p, out, 0.007), down, long)], (t) => 0.0095 * (1 - t * 0.8), {
      sides: 4, seg: 2, flat: 0.8, out, grain: GRAIN.plain, gloss: 0.25, color: (t) => mix(DARK, LIGHT, 0.42 + t * 0.3).map((v) => v * bright), ao: (t) => lerp(0.8, 1, t),
    }, whole)
  }
}

export function head(l: Look, g = PLAY): Doll {
  const s = sculpt(l, g.close)
  const [DARK, LIGHT] = [rgb(l.dark), rgb(l.light)]
  const h = new Doll(g.cell)
  if (g.close) h.attach(g.close.eyes(l, s.orbs, s.face), [0, 0, 0], [0, 0, 0], 1, whole)
  h.add(s.whole, skin(l, s, g), { trans: 0.25, gloss: 0.15 }, whole)
  // 눈썹과 속눈썹의 선
  const { x: eyeX = 0.056, w: eyeW = 0.0265, tilt, up: open } = l.eye
  const { from = 0.022, thick, color } = l.brow
  const brow = color === undefined ? mix(DARK, LIGHT, 0.12) : rgb(color)
  const arch = archOf(l)
  const bushy = (t: number) => Math.sin(Math.PI * clamp(0.2 + t * 0.75)) ** 0.6
  g.close?.brow(h, l, s.onFace, arch, brow)
  for (const side of g.close ? [] : SIDES) {
    const along = (a: number, b: number, y: (t: number) => number, off: number) => [0, 0.25, 0.5, 0.75, 1].map((t): V3 => plus(s.onFace(side * lerp(a, b, t), y(t)), [0, 0, 1], off))
    h.tube(along(from, 0.098, arch, 0.002), (t) => 0.0085 * thick * bushy(t), { sides: 5, seg: 8, flat: 0.45, out: [0, 0, 1], grain: GRAIN.plain, color: () => brow, gloss: 0.15 }, whole)
    h.tube(along(eyeX - eyeW, eyeX + eyeW, (t) => EYE_Y + tilt * (t - 0.5) * 2 * eyeW + open * Math.max(0, 1 - (t * 2 - 1) ** 2) ** 0.75, 0.0006), (t) => 0.0026 * (0.55 + 0.45 * Math.sin(t * Math.PI)), { sides: 4, seg: 6, grain: GRAIN.plain, color: () => rgb(0x1d110b), gloss: 0.1 }, whole)
  }
  if (l.beard) (g.close?.beard ?? beard)(h, l, s)

  // 머리털: 바탕 한 겹 위에 가닥을 눕힌다
  const hair = new Doll(g.base)
  /** 머리통에서 d 만큼 뜬 자리 */
  const cap = (d: number, x: number, y: number, z: number) => {
    const below = s.hairline(x, z) - y + 0.012 * (noise(x * 90, y * 90, z * 90, 3) - 0.5)
    // 크게 볼 때는 나는 금으로 갈수록 얇아져 살에 스민다: 두께가 그대로면 모자의 테로 보인다
    return Math.max(d - (g.close ? lerp(-0.004, 0.006, coverOf(l, s, x, y, z)) : 0.007), below * 0.55, -d - 0.03) * 0.8
  }
  hair.add(
    free((x, y, z) => cap(s.skull.d(x, y, z), x, y, z), [-0.18, -0.13, -0.2, 0.18, 0.225, 0.18], (at, out) => {
      each(s.skull, at, out)
      for (let i = 0; i < at.n; i++) out[i] = cap(out[i]!, at.x[i]!, at.y[i]!, at.z[i]!)
    }),
    (_x, y) => mix(DARK, LIGHT, g.under).map((v) => v * crown(y)),
    { gloss: 0.2 },
    whole,
  )
  l.hair(combing(hair, l, s, g))
  // 빛은 가닥보다 머리통의 둥근 면을 따라 받는다: 가닥마다 반짝이면 놀 때의 크기에서 자글거린다
  const mane = hair.bake()
  const at = spots(mane.pos.length / 3)
  for (let i = 0; i < at.n; i++) {
    at.x[i] = mane.pos[i * 3]!
    at.y[i] = mane.pos[i * 3 + 1]!
    at.z[i] = mane.pos[i * 3 + 2]!
  }
  const { dir } = slopes(s.skull, at, 0.004)
  // 묶은 꼬리처럼 머리통에서 떨어진 것은 제 빛을 받는다
  measure(s.skull, at).forEach((off, i) => {
    const [a, b, c] = [i * 3, i * 3 + 1, i * 3 + 2]
    mane.nor.set(unit(between([mane.nor[a]!, mane.nor[b]!, mane.nor[c]!], [dir[a]!, dir[b]!, dir[c]!], g.round * (1 - smoothstep(0.05, 0.1, off)))), a)
  })

  // 목은 옷깃 속까지 이어지고, 거기서 가슴을 따른다. 살에서 떨어져 어깨까지 내려온 머리털은 가슴을 반쯤 따른다: 고개를 돌려도 어깨에 박히지 않는다
  const [doll, AT, SCALE] = [new Doll(0.01), [0, 1.778, 0.08] as V3, 0.99]
  const either = (k: number): ReturnType<Follow> => [[B.chest, 1 - k], [B.head, k]]
  doll.attach(h.bake(), AT, [0, 0, 0], SCALE, (_x, y) => either(smoothstep(1.5, 1.605, y)))
  doll.attach(mane, AT, [0, 0, 0], SCALE, (x, y, z) => {
    const low = smoothstep(1.73, 1.65, y) * smoothstep(0.12, 0.04, z)
    return either(low ? 1 - 0.5 * low * smoothstep(0.012, 0.045, s.whole.d(x / SCALE, (y - AT[1]) / SCALE, (z - AT[2]) / SCALE)) : 1)
  })
  return doll
}
