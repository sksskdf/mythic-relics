import { clamp, lerp, noise, rgb, smoothstep, type V3 } from './clay'
import { cross, dot, plus, slope, unit } from './doll'
import type { Comb, Look } from './head'

/**
 * 얼굴 여덟. 번호는 사용자가 좋다고 한 그림의 번호이고, 고르는 화면의 번호와 같다.
 * 모두 평범한 어른이다. 실제 사람이나 이름난 인물을 닮게 고치지 않는다.
 */

/** 0에서 부드럽게 부풀어 1에 머문다: 가닥이 뿌리에서 솟는 모양 */
const swell = (t: number) => Math.sin(clamp(t) * 1.57)

/** 1. 앞으로 흘러내리고 왼쪽으로 조금 쏠린, 빗지 않은 머리 */
const tousled = ({ R, roots, lock, edge }: Comb) => {
  roots(330, (root, dir) => {
    const stray = (R() - 0.5) * 0.5
    lock(root, (t) => [dir[0] * 0.8 + 0.34 + stray + 0.25 * Math.sin(t * 5 + root[1] * 40), -0.55 * (1 - dir[1]) - 0.12 - t * 0.35, dir[2] * 0.8 + (dir[2] > -0.2 ? 0.3 : -0.2) - stray * 0.5], ((dir[2] > 0.3 ? 0.062 : 0.078) + R() * 0.028) * (1 - 0.35 * smoothstep(-0.02, -0.08, root[1])), 0.0135 + R() * 0.004)
  })
  edge(0.02, (p) => [p[0] * 3 + 0.3, -0.7, 0.4])
}

/** 2. 옆과 뒤는 짧고, 정수리의 긴 머리를 왼쪽으로 쓸어 넘겨 이마 한쪽에 드리웠다 */
const swept = ({ R, roots, lock, edge }: Comb) => {
  const long = (p: V3) => p[1] > 0.112 - 0.03 * smoothstep(0, -0.12, p[2])
  roots(260, (root) => {
    if (!long(root)) lock(root, () => [root[0] * 0.6, -1, -0.5], 0.034 + R() * 0.012, 0.0115, { lift: (t) => 0.004 + 0.004 * t, seg: 3, sides: 4 })
  })
  roots(330, (root) => {
    if (!long(root)) return
    const front = smoothstep(-0.04, 0.11, root[2])
    lock(root, (t) => [1, -0.15 - t * 0.9 * front, -0.4 + 0.75 * front + 0.22 * Math.sin(t * 5 + root[2] * 30) - t * 0.3], 0.105 + R() * 0.045 + 0.02 * front * smoothstep(-0.12, 0.06, root[0]), 0.0175, { lift: (t) => 0.006 + 0.034 * swell(t * 1.35) * (0.65 + 0.35 * front), stick: 0.8 })
  })
  edge(0.024, () => [1, -0.1, -0.2])
}

/** 3. 이마에서 세워 뒤로 넘긴 굽슬한 머리. 몇 가닥이 이마로 떨어진다 */
const windblown = ({ R, roots, root: at, lock, edge }: Comb) => {
  roots(330, (root) => {
    const front = smoothstep(-0.02, 0.12, root[2])
    const [wave, stray] = [root[0] * 34 + R(), (R() - 0.5) * 0.55]
    lock(root, (t) => [root[0] * 2 + 0.3 + stray + 0.42 * Math.sin(t * 6.5 + wave), -0.1 - (1 - front) * 0.8 - t * 0.35, -0.9], 0.085 + R() * 0.055 - (root[1] < 0.02 ? 0.035 : 0), 0.0125 + R() * 0.003, { lift: (t) => 0.004 + (0.01 + 0.022 * front) * swell(t * 1.6) + t * 0.01, stick: 0.75 })
  })
  for (const [a, long] of [[-0.1, 0.075], [0.06, 0.085], [0.2, 0.07]] as const)
    lock(at([Math.sin(a) * 0.8, 0.66, Math.cos(a) * 0.8]), (t) => [0.75 - t * 0.5, 0.25 - t * 1.5, 0.7 - t * 0.9], long, 0.0085, { lift: (t) => 0.006 + 0.022 * swell(t * 1.6), stick: 0.8 })
  edge(0.024, (p) => [p[0] * 3, 0.5, -1.1])
}

/** 4. 바짝 깎은 머리: 짧은 털이 머리통에 붙어 있다. 크게 볼 때는 나는 금으로 갈수록 성기고 짧아져 살이 비친다 */
const cropped = ({ R, fine, fuzz, roots, strand, above, skull }: Comb) => {
  const flow = (p: V3): V3 => [p[0] * 2 + 0.2, -0.4, 0.8 - Math.abs(p[0]) * 3]
  if (!fine) return fuzz(420, 0.012, 0.011, flow)
  roots(5400, (p) => {
    const thick = smoothstep(-0.002, 0.024, above(p))
    if (R() > 0.3 + 0.7 * thick) return
    const [out, along, long] = [slope(skull, p), unit(flow(p)), (0.008 + R() * 0.008) * (0.55 + 0.45 * thick)]
    // 털이 눕는 쪽은 자리마다 조금씩 다르다
    const to = unit(plus(along, cross(out, along), (noise(p[0] * 30, p[1] * 30, p[2] * 30, 4) - 0.5) * 2.4 + (R() - 0.5) * 0.5))
    const top = 0.003 + 0.005 * thick + 0.35 * long
    strand([plus(p, out, 0.003), plus(plus(p, out, top), to, 0.6 * long), plus(plus(p, out, top), to, 1.25 * long)], (t) => 0.0042 * (1 - t * 0.75), { sides: 5, seg: 2, flat: 0.8 })
  })
}

/** 5. 굽이치는 짧은 곱슬이 이마까지 내려온다 */
const curly = ({ R, fine, roots, strand, edge, skull }: Comb) => {
  const curl = (root: V3, dir: V3) => {
    const out = slope(skull, root)
    const to: V3 = [dir[0] * 0.9 + 0.15 + (R() - 0.5) * 0.9, -0.5 - R() * 0.4, dir[2] * 0.9 + 0.1 + (R() - 0.5) * 0.9]
    const along = unit(plus(to, out, -dot(to, out)))
    const across = cross(out, along)
    const [long, turn] = [0.046 + R() * 0.022, R() * 6.28]
    strand(
      Array.from({ length: 9 }, (_, i): V3 => {
        const t = i / 8
        const high = 0.004 + 0.024 * swell(t * 1.5) - 0.012 * smoothstep(0.7, 1, t)
        return plus(plus(plus(root, along, long * t), out, high), across, 0.011 * Math.sin(t * 8.5 + turn) * (0.4 + 0.6 * t))
      }),
      (t) => 0.0105 * (t < 0.2 ? 0.7 + t * 1.5 : 1 - ((t - 0.2) / 0.8) ** 2 * 0.8),
      { sides: 5, seg: 9, flat: 0.75 },
    )
  }
  roots(fine ? 620 : 300, curl)
  edge(0.018, (p) => [p[0] * 3, -0.6, 0.4])
}

/** 6. 뒤로 묶은 머리. 묶은 끝이 왼쪽 어깨로 넘어오고, 관자놀이에 잔머리가 흘러내린다 */
const tied = ({ R, roots, root: at, lock, strand, edge }: Comb) => {
  const knot: V3 = [0.01, -0.01, -0.185]
  roots(300, (root) => {
    const [far, stray, turn] = [Math.hypot(knot[0] - root[0], knot[1] - root[1], knot[2] - root[2]), (R() - 0.5) * 0.1, R() * 6]
    lock(root, (t, p) => [knot[0] - p[0] + root[0] * 0.35 + stray + 0.05 * Math.sin(t * 6 + turn), knot[1] - p[1] + 0.06, knot[2] - p[2] - 0.05], Math.min(0.2, far * 1.15), 0.012, { lift: (t) => 0.004 + 0.012 * swell(t * 1.6), tip: 0.3, stick: 1 })
  })
  for (let i = 0; i < 12; i++) {
    const [turn, wide, long] = [i * 2.4, 0.022 * Math.sqrt((i + 0.5) / 12), 0.8 + R() * 0.3]
    const [x, y] = [Math.cos(turn) * wide, Math.sin(turn) * wide]
    // 끝은 멜빵 위에 얹힌다
    strand([[knot[0] + x * 0.5, knot[1] + y * 0.5, knot[2] + 0.02], [0.05 + x, -0.035 + y, -0.205], [0.11 + x * 1.7, -0.085 * long + y * 1.2, -0.16], [0.148 + x * 1.8, Math.max(-0.128 * long + y * 0.6, -0.12), -0.085 - y]], (t) => 0.0135 * (1 - t ** 2.2 * 0.8), { seg: 7, bright: 1.15 })
  }
  for (let i = 0; i < 10; i++) {
    const side = i % 5 < 3 ? 1 : -1
    const [a, turn] = [side * (0.42 + R() * 0.55), R() * 6]
    lock(at([Math.sin(a) * 0.8, 0.6 + R() * 0.14, Math.cos(a) * 0.8]), (t, p) => [side * (Math.abs(p[0]) < 0.13 ? 1.1 : 0.05), -0.8 - t, 0.05 - t * 0.15 + 0.4 * Math.sin(t * 6 + turn)], 0.1 + R() * 0.085, 0.0085, { lift: (t) => 0.007 + 0.018 * swell(t * 1.8), fall: -0.02, long: true })
  }
  edge(0.016, (p) => [p[0] * 1.5, 0.15, -1.3])
}

/** 7. 오른쪽에서 가르마를 타 턱까지 드리운 짙은 머리 */
const parted = ({ R, fine, roots, root: at, lock, strand, edge, above }: Comb) => {
  const part = -0.05
  const line = (z: number) => part + 0.014 * Math.sin(z * 34)
  const drape = (root: V3) => {
    const side = root[0] > line(root[2]) + (R() - 0.5) * (fine ? 0.004 : 0.034) ? 1 : -1
    // 크게 볼 때 이마에서 높이 솟으면 얹은 테로 보인다: 나는 금에서는 낮게 눕는다
    const low = fine ? lerp(0.4, 1, smoothstep(0, 0.05, above(root))) : 1
    const back = smoothstep(0.02, -0.12, root[2])
    const [wide, stray, turn] = [0.088 + R() * 0.05, (R() - 0.5) * 0.35, R() * 1.4]
    const long = Math.max(0.07, root[1] + 0.03 + Math.max(0, 0.13 - Math.abs(root[0])) * 0.62) * (0.85 + R() * 0.28)
    lock(root, (t, p) => {
      const over = Math.abs(p[0]) < wide && p[2] > -0.1 ? 1 : 0.1
      return [side * over + stray * 0.3, -0.25 - 0.9 * (1 - over) - 0.6 * smoothstep(0.1, 0, p[1]), (over > 0.5 ? -0.28 : 0.1 - back * 0.4) + stray + 0.34 * Math.sin(t * 7 + turn)]
    }, long, fine ? 0.007 + R() * 0.0115 : 0.0125 + R() * 0.004, { lift: (t) => 0.005 + 0.028 * low * swell(t * 2.4) - 0.006 * t, fall: 0, tip: 0.08, seg: 7, long: true })
  }
  roots(330, drape)
  roots(500, (root) => {
    if (Math.abs(root[0] - part) < 0.022 && root[2] > -0.12) drape(root)
  })
  // 가르마로 비치는 살
  if (fine)
    strand(Array.from({ length: 9 }, (_, i) => {
      const a = 0.9 - i * 0.19
      return at([line(0.155 * Math.sin(a) - 0.015) / 0.15, Math.cos(a), Math.sin(a)])
    }), (t) => 0.0085 + 0.0045 * Math.sin(Math.PI * t) ** 0.5, { seg: 4, flat: 0.75, color: rgb(0x9c6b50) })
  edge(0.022, (p) => [p[0] > part ? 1.2 : -1.2, -0.3, -0.2])
}

/** 8. 갈기처럼 뒤로 뻗은 숱 많은 머리 */
const maned = ({ R, roots, lock, edge }: Comb) => {
  roots(260, (root) => {
    const front = smoothstep(-0.06, 0.12, root[2])
    lock(root, (t) => [root[0] * 3.2 + Math.sign(root[0] || 1) * 0.12 + 0.2 * Math.sin(t * 6 + root[1] * 40), 0.12 - (1 - front) * 0.7 - t * 0.45, -0.85], 0.13 + R() * 0.06, 0.0195, { lift: (t) => 0.006 + (0.022 + 0.03 * front) * swell(t * 1.5), stick: 0.55 })
  })
  edge(0.024, (p) => [p[0] * 3, 0.5, -1.1])
}

export const LOOKS: readonly Look[] = [
  {
    cheek: [0.082, -0.026, 1], hollow: 0.35, jaw: [0.094, -0.082], chin: [0.034, -0.178, 0.076], ridge: [0.051, 1.05],
    nose: { y: -0.044, z: 0.181, tip: 0.0205, bump: 0.0028 },
    eye: { up: 0.01, low: 0.0092, tilt: -0.06, shade: 0.8 },
    brow: { in: 0.058, mid: 0.065, out: 0.052, thick: 1 },
    mouth: { w: 0.035 }, stubble: 0.75, dark: 0x2f1d10, light: 0x7c5836, front: 0.128, hair: tousled,
  },
  {
    cheek: [0.086, -0.03, 1.05], hollow: 0.2, jaw: [0.1, -0.082], chin: [0.04, -0.172, 0.078], ridge: [0.05, 1.05],
    nose: { y: -0.032, z: 0.174, tip: 0.0225, r: 0.016, bump: -0.003, wings: 1.05 },
    eye: { w: 0.0275, up: 0.0105, low: 0.0095, tilt: -0.02, shade: 0.8 },
    brow: { in: 0.056, mid: 0.063, out: 0.056, thick: 1.3 },
    mouth: { y: -0.102, w: 0.038 }, stubble: 0.5, dark: 0x1f0f08, light: 0x62361f, front: 0.128, hair: swept,
  },
  {
    mid: 0.97, cheek: [0.084, -0.024, 1.05], hollow: 0.5, jaw: [0.094, -0.082], chin: [0.038, -0.184, 0.078], ridge: [0.052, 1],
    nose: { y: -0.05, z: 0.18, tip: 0.02, bump: 0.005, wings: 1.05 },
    eye: { w: 0.027, up: 0.0095, low: 0.0088, tilt: -0.08, shade: 0.85 },
    brow: { in: 0.059, mid: 0.065, out: 0.052, thick: 0.95 },
    mouth: { y: -0.116, w: 0.036, bend: -0.003 }, stubble: 0.95, dark: 0x2a190e, light: 0x865a36, front: 0.138, hair: windblown,
  },
  {
    mid: 1.03, cheek: [0.084, -0.03, 1], hollow: 0, jaw: [0.108, -0.09], chin: [0.046, -0.174, 0.074], ridge: [0.05, 1.05],
    nose: { y: -0.04, z: 0.174, tip: 0.024, r: 0.019, bump: 0.009, wings: 1.2, skew: 0.007 },
    eye: { up: 0.01, low: 0.009, tilt: -0.08, shade: 0.75 },
    brow: { in: 0.06, mid: 0.064, out: 0.052, from: 0.026, thick: 1 },
    mouth: { w: 0.039, bend: -0.001, up: 0.9, low: 1.1 }, stubble: 0.9, dark: 0x1e150f, light: 0x4a3526, front: 0.138, hair: cropped,
  },
  {
    mid: 1.05, cheek: [0.084, -0.036, 1.08], hollow: 0, jaw: [0.098, -0.082], chin: [0.04, -0.17, 0.076], ridge: [0.053, 0.95],
    nose: { y: -0.042, z: 0.171, tip: 0.025, r: 0.018, bump: -0.003, wings: 1.35 },
    eye: { x: 0.058, w: 0.028, up: 0.0098, low: 0.0088, tilt: -0.1, shade: 0.8, iris: 0x2c1b10 },
    brow: { in: 0.062, mid: 0.067, out: 0.052, from: 0.027, thick: 1.05 },
    mouth: { w: 0.037, up: 1.2, low: 1.25 }, stubble: 0.8, dark: 0x17100b, light: 0x503320, front: 0.122, hair: curly,
  },
  {
    skull: 0.98, mid: 0.93, cheek: [0.084, -0.018, 1.12], hollow: 1.1, jaw: [0.086, -0.082], chin: [0.032, -0.182, 0.08], ridge: [0.052, 1.05],
    nose: { y: -0.056, z: 0.181, tip: 0.017, r: 0.015, bump: 0.016, wings: 0.95 },
    eye: { x: 0.054, up: 0.0092, low: 0.0088, tilt: -0.08, shade: 1.1, iris: 0x4a4a3a },
    brow: { in: 0.06, mid: 0.066, out: 0.05, thick: 0.8, color: 0x3a2c1e },
    mouth: { y: -0.116, w: 0.034, bend: -0.004, up: 0.8, low: 0.9 }, stubble: 1.1, dark: 0x312216, light: 0x8f6c4a, front: 0.14, hair: tied,
  },
  {
    mid: 1.02, cheek: [0.087, -0.024, 1.08], hollow: 0.3, jaw: [0.097, -0.082], chin: [0.038, -0.176, 0.074], ridge: [0.053, 0.85],
    nose: { top: 0.134, y: -0.04, z: 0.17, tip: 0.021, r: 0.015, bump: 0, wings: 1.15 },
    eye: { x: 0.057, w: 0.029, up: 0.0088, low: 0.008, tilt: 0, shade: 0.65, iris: 0x24170e },
    brow: { in: 0.06, mid: 0.066, out: 0.058, from: 0.027, thick: 0.75 },
    mouth: { w: 0.036, up: 1, low: 1.1 }, stubble: 0.6, dark: 0x18110d, light: 0x4b3525, front: 0.136, hair: parted,
  },
  {
    mid: 1.03, cheek: [0.088, -0.026, 1.15], hollow: 0.3, jaw: [0.1, -0.082], chin: [0.042, -0.178, 0.078], ridge: [0.049, 1.3],
    nose: { y: -0.046, z: 0.182, tip: 0.0235, r: 0.0185, bump: 0.007, wings: 1.2 },
    eye: { up: 0.0095, low: 0.0095, tilt: -0.1, shade: 1 },
    brow: { in: 0.056, mid: 0.061, out: 0.048, thick: 1.5 },
    mouth: { w: 0.038, bend: 0 }, stubble: 1, dark: 0x25120a, light: 0x764424, front: 0.13, beard: true, hair: maned,
  },
]
