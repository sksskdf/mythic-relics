import { PACKS } from '../pack'
import { B } from '../rig'
import { cloth } from './body'
import { ball, clamp, GRAIN, lerp, mix, noise, place, rgb, rod, smoothstep, type Color, type V3 } from './clay'
import { Doll, join, moved, only, ring, type Follow } from './doll'

/** 등에 진 청동 종과 어깨끈, 종에 앉은 까마귀 둘. 종은 제 자리에서 입이 원점이고 위가 +y 다 */

const TURN = Math.PI * 2
const GOLD = rgb(0xf39a26)
const TARNISH = rgb(0x8a5a20)
const LEATHER = rgb(0x5a3a26)
const CROW = rgb(0x1d222c)
const CROW_SHEEN = rgb(0x39455a)
const SIZE = 0.86

/** 종의 옆모습: [반지름, 높이] 를 위에서 입까지 */
const OUTLINE = [[0, 1.065], [0.1, 1.06], [0.19, 1.03], [0.255, 0.965], [0.288, 0.87], [0.3, 0.74], [0.312, 0.6], [0.33, 0.46], [0.358, 0.33], [0.4, 0.21], [0.452, 0.115], [0.488, 0.062], [0.5, 0.03], [0.494, 0]] as const
const HOLLOW = [[0.494, 0], [0.478, -0.02], [0.44, -0.022], [0.412, 0.004], [0.372, 0.09], [0.335, 0.2], [0.3, 0.34], [0.275, 0.52], [0.262, 0.72], [0, 0.95]] as const
/** 그 높이에서 종의 반지름 */
function girth(y: number) {
  const i = OUTLINE.findIndex((p) => y >= p[1])
  if (i < 1) return i < 0 ? 0.5 : 0
  const [a, b] = [OUTLINE[i - 1]!, OUTLINE[i]!]
  return lerp(b[0], a[0], (y - b[1]) / (a[1] - b[1] || 1))
}
const bronze = (a: number, y: number): Color => mix(GOLD, TARNISH, clamp((noise(Math.cos(a) * 3 + 5, y * 4, Math.sin(a) * 3, 3) - 0.62) * 4) * 0.35)
const METAL = { gloss: 1, glow: 0.1 }

function bell(): Doll {
  const doll = new Doll(0.02)
  const all = only(B.pack)
  const spun = (outline: readonly (readonly [number, number])[], out: number, color: (a: number, row: number) => Color, o: { gloss: number; glow: number; ao?: (row: number) => number }) =>
    doll.sheet(30, outline.length - 1, (u, v) => {
      const [r, y] = outline[Math.round(v * (outline.length - 1))]!
      return [Math.cos(u * TURN) * r, y, Math.sin(u * TURN) * r]
    }, {
      loop: true, gloss: o.gloss, glow: o.glow, out: (u, v) => [Math.cos(u * TURN) * out, v === 0 ? out : 0.01 * out, Math.sin(u * TURN) * out],
      color: (u, v) => color(u * TURN, Math.round(v * (outline.length - 1))), ao: (_u, v) => o.ao?.(Math.round(v * (outline.length - 1))) ?? 1,
    }, all)
  spun(OUTLINE, 1, (a, i) => bronze(a, OUTLINE[i]![1]), METAL)
  // 두꺼운 입술에서 어두운 속으로
  spun(HOLLOW, -1, (a, i) => mix(bronze(a, 0), [0.004, 0.003, 0.003], (i - 2) / 3), { gloss: 0, glow: 0, ao: (i) => lerp(1, 0.05, clamp((i - 2) / 4)) })
  const hoop = (y: number, r: number, wave: (a: number) => V3 = () => [0, 0, 0], seg = 30) =>
    doll.tube(Array.from({ length: seg + 1 }, (_, i) => {
      const a = (i / seg) * TURN
      const [dr, dy] = wave(a)
      return [Math.cos(a) * (girth(y + dy) + dr), y + dy, Math.sin(a) * (girth(y + dy) + dr)] as V3
    }), () => r, { sides: 5, seg, grain: GRAIN.plain, out: [0, 1, 0], color: (t) => bronze(t * TURN, y), ...METAL }, all)
  hoop(0.155, 0.018)
  hoop(0.8, 0.016)
  // 굵은 끈무늬 띠: 두 줄이 엇갈려 넘는다
  for (const s of [0, 1]) hoop(0.63, 0.027, (a) => [0.016 + Math.cos(a * 18 + s * Math.PI) * 0.01 * (s ? 1 : -1), Math.sin(a * 9 + s * Math.PI) * 0.088, 0], 90)
  doll.tube(Array.from({ length: 9 }, (_, i) => [Math.cos((i / 8) * Math.PI) * 0.095, 1.05 + Math.sin((i / 8) * Math.PI) * 0.145, 0] as V3), () => 0.034, { sides: 6, seg: 10, grain: GRAIN.plain, color: () => GOLD, ...METAL }, all)
  doll.tube([[0, 0.9, 0], [0.02, 0.4, 0.05], [0.05, 0.1, 0.12]], () => 0.022, { sides: 5, seg: 3, grain: GRAIN.plain, color: () => rgb(0x3a3230) }, all)
  doll.add(ball(0.06, 0.03, 0.14, 0.085, 0.1, 0.085), () => rgb(0x7a6c60), { gloss: 0.6 }, all)
  return doll
}

/** 까마귀: +z 를 본다. 앉은 자리가 원점 */
function crow(follow: Follow): Doll {
  const doll = new Doll(0.018)
  const feather = (_x: number, y: number, z: number) => mix(CROW, CROW_SHEEN, (y - 0.18) * 4 - z)
  doll.add(join(0.06, place(ball(0, 0, 0, 0.082, 0.08, 0.15), [0, 0.135, 0], [-0.45, 0, 0]), ball(0, 0.262, 0.1, 0.062, 0.06, 0.07), rod([0, 0.19, 0.07], 0.058, [0, 0.25, 0.095], 0.052)), feather, { gloss: 0.7 }, follow)
  doll.tube([[0, 0.262, 0.15], [0, 0.258, 0.21], [0, 0.232, 0.262]], (t) => 0.026 * (1 - t * 0.85), { sides: 5, seg: 3, grain: GRAIN.plain, color: () => rgb(0x4b4a4c), gloss: 0.7 }, follow)
  for (const s of [-1, 1]) {
    doll.add(ball(s * 0.052, 0.278, 0.13, 0.015), () => rgb(0xe4e8ea), { cell: 0.01, gloss: 1, glow: 0.3 }, follow)
    doll.add(place(ball(0, 0, 0, 0.026, 0.062, 0.165), [s * 0.074, 0.14, -0.035], [-0.42, s * 0.1, 0]), () => CROW_SHEEN, { gloss: 0.7 }, follow)
    doll.tube([[s * 0.03, 0.08, 0.02], [s * 0.034, 0, 0.03]], () => 0.01, { sides: 4, seg: 1, grain: GRAIN.plain, color: () => rgb(0x2a2a2e) }, follow)
  }
  for (const i of [-1, 0, 1]) doll.tube([[0, 0.09, -0.1], [i * 0.022, 0.035, -0.2], [i * 0.045, -0.01, -0.3]], () => 0.026, { sides: 4, seg: 3, flat: 0.3, out: [0, 1, 0], grain: GRAIN.plain, color: () => CROW, gloss: 0.6, cap: true }, follow)
  return doll
}

/** 종을 어깨뼈 사이에 매단다. 끈의 앞은 옷과 똑같이 따르고, 등 뒤에서 차츰 종을 따른다 */
export function bellPack(): Doll {
  const { at, riders } = PACKS.bell
  const turn: V3 = [0.39, 0, 0.0324]
  const doll = new Doll(0.014)
  // 매달린 고리(높이 1.05)가 at 에 오게 놓는다
  const hang = moved([0, 0, 0], turn, SIZE)(0, 1.05, 0)
  const mouth: V3 = [at[0] - hang[0], at[1] - hang[1], at[2] - hang[2]]
  doll.attach(bell().bake(), mouth, turn, SIZE)
  const inBell = moved(mouth, turn, SIZE)
  const over: Follow = (x, y, z) => {
    const k = smoothstep(-0.09, -0.27, z) * smoothstep(1.3, 1.45, y)
    return [...cloth(x, y, z).map(([b, w]) => [b, w * (1 - k)] as const), [B.pack, k]]
  }
  for (const s of [1, -1])
    doll.tube([
      [s * 0.095, 0.975, 0.186], [s * 0.125, 1.18, 0.222], [s * 0.13, 1.4, 0.2], [s * 0.13, 1.556, 0.085], [s * 0.124, 1.592, -0.03], [s * 0.104, 1.585, -0.15],
      inBell(s * 0.04, 1.105, 0.085), inBell(s * 0.012, 1.1, 0), inBell(s * 0.006, 1.08, -0.045),
    ], (t) => 0.05 - 0.018 * smoothstep(0.62, 0.86, t), { sides: 6, seg: 26, flat: 0.34, out: [0, 1, 0.35], grain: GRAIN.plain, color: (t) => LEATHER.map((v) => v * (0.92 + 0.06 * Math.sin(t * 40))), gloss: 0.45, cap: true }, over)
  for (const [p, r] of [[[0.128, 1.17, 0.25], [1.45, 0.12, 0]], [[0.131, 1.325, 0.238], [1.62, 0.12, 0]], [[-0.13, 1.27, 0.246], [1.5, -0.12, 0]]] as [V3, V3][])
    doll.add(place(ring(0.054, 0.0195), p, r), () => GOLD, { ...METAL, glow: 0.35 }, over)
  riders.forEach((p, i) => doll.attach(crow(only(B.extra1 + i)).bake(), [p[0], p[1] - 0.006, p[2]], [0, i ? -2.2 : 0.5, 0], 1.05))
  return doll
}
