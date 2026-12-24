import { B } from '../rig'
import { ball, carve, clamp, GRAIN, lerp, mix, noise, place, rgb, rng, rod, smoothstep, type V3 } from './clay'
import { between, cross, Doll, dot, free, join, plus, ring, slope, unit, type Rigged } from './doll'
import { EYE_Y, head, hit, SIDES, type Close, type Comb, type Grade, type Look } from './head'
import { LOOKS } from './heads'

/**
 * 얼굴을 고르는 화면의 큰 그림에만 하는 일. 그림은 미리 찍어 두므로(scripts/night-faces.mjs) 면을 아끼지 않는다.
 * 데모는 이 파일을 부르지 않는다: 놀 때의 머리는 head.ts 와 heads.ts 만으로 빚는다.
 */

/** 눈알의 반지름 셋과 눈꺼풀의 두께 */
const ORB: V3 = [0.036, 0.031, 0.029]
const LID = 0.0034
const eyeOf = (l: Look) => ({ x: 0.056, w: 0.0265, iris: 0x3d2a1b, ...l.eye })

/** 눈이 뜬 자리에서 벗어난 만큼 (안쪽은 음수) */
const slit = (l: Look) => {
  const { x: ex, w, tilt, up, low } = eyeOf(l)
  return (x: number, y: number) => {
    const a = Math.abs(x) - ex
    const v = y - EYE_Y - tilt * a
    const wide = 1 - (a / w) ** 2
    return wide > 0 ? Math.max(v - up * wide ** 0.75, -v - low * wide ** 0.9) : Math.hypot(Math.abs(a) - w, v)
  }
}

const close: Close = {
  /** 귓바퀴의 테, 그 안의 둔덕, 귓구멍 앞의 살, 귓불 */
  ears: (wide) =>
    SIDES.map((s) => {
      const rim = (a: number, tall: number, deep: number, x: number): V3 => [s * (0.146 * wide + x), 0.003 + tall * Math.sin(a), -0.012 + deep * Math.cos(a)]
      const bow = (from: number, to: number, tall: number, deep: number, x: (t: number) => number, r: (t: number) => number) => {
        const at = Array.from({ length: 10 }, (_, i) => i / 9)
        return at.slice(1).map((t, i) => rod(rim(lerp(from, to, at[i]!), tall, deep, x(at[i]!)), r(at[i]!), rim(lerp(from, to, t), tall, deep, x(t)), r(t)))
      }
      // 둘째 덩이가 테의 안쪽을 메운다: 비우면 테와 귀 사이로 뒤가 비친다
      const cup = join(0.004, ball(s * (0.146 * wide + 0.002), 0, -0.012, 0.0135, 0.04, 0.026), ball(s * (0.146 * wide + 0.007), 0.003, -0.012, 0.0075, 0.0385, 0.0255))
      const shell = carve(0.004, cup, ball(s * (0.146 * wide + 0.019), 0.002, -0.009, 0.0125, 0.031, 0.02))
      return join(
        0.0035,
        shell,
        ...bow(0.35, 4.1, 0.0385, 0.0255, (t) => 0.008 + 0.007 * Math.sin(t * 3.1), (t) => 0.0046 - 0.0012 * t),
        ...bow(1.5, 4.5, 0.022, 0.0135, (t) => 0.0085 + 0.0045 * Math.sin(t * 3.1), () => 0.0034),
        ball(s * (0.146 * wide + 0.007), -0.006, 0.011, 0.0065, 0.0085, 0.0055),
        ball(s * (0.146 * wide + 0.005), -0.035, -0.006, 0.0075, 0.0125, 0.0125),
      )
    }),

  orbs: (l, onFace) =>
    SIDES.map((side) => {
      const [x, y, z] = onFace(side * eyeOf(l).x, EYE_Y)
      return [x, y, z + 0.001 - ORB[2]]
    }),

  /** 눈알을 살로 덮은 뒤, 눈이 뜬 만큼 연다 */
  lids(l, face, orbs) {
    const open = slit(l)
    const back = orbs[0]![2]
    const covered = join(0.008, face, ...orbs.map(([x, y, z]) => ball(x, y, z, ORB[0] + LID, ORB[1] + LID, ORB[2] + LID)))
    return free((x, y, z) => {
      const d = covered.d(x, y, z)
      return d > 0.02 || z < back ? d : Math.max(d, -Math.max(open(x, y), back - z) * 0.7)
    }, face.box)
  },

  eyes(l, orbs, lidded) {
    const eyes = new Doll(0.0011)
    const whole = () => [[B.head, 1]] as [number, number][]
    const { x: ex, w, tilt, up, iris } = eyeOf(l)
    const [IRIS, RIM, WHITE, CORNER, PUPIL] = [rgb(iris).map((v) => v * 1.9), rgb(0x120c08), rgb(0xd8cdbf), rgb(0xb07a68), rgb(0x050303)]
    orbs.forEach(([x, y, z], i) => {
      const side = SIDES[i]!
      eyes.add(
        ball(x, y, z, ...ORB),
        (px, py) => {
          const a = px - side * ex
          const v = py - EYE_Y - tilt * a * side
          const r = Math.hypot(a + 0.005, v - 0.0008)
          const streak = 0.75 + 0.5 * noise(Math.atan2(v, a + 0.005) * 9 + 40, r * 300, 1, 3)
          let c = mix(WHITE, CORNER, smoothstep(0.6, 1.05, Math.abs(a / w)) * 0.8)
          c = mix(c, mix(IRIS.map((q) => q * streak), RIM, smoothstep(0.0075, 0.0112, r) * 0.85), smoothstep(0.0122, 0.0108, r))
          c = mix(c, PUPIL, smoothstep(0.0056, 0.0046, r))
          // 윗눈꺼풀이 드리운 그늘
          const lid = up * Math.max(0, 1 - (a / w) ** 2) ** 0.75
          return c.map((q) => q * (1 - 0.6 * smoothstep(0.0075, 0, lid - v)))
        },
        { gloss: 0.9, shade: 1 },
        whole,
      )
      // 눈에 맺힌 빛
      const on = (dx: number, dy: number): V3 => [side * ex - 0.005 + dx, EYE_Y + dy, z + ORB[2] * Math.sqrt(1 - ((side * ex - 0.005 + dx - x) / ORB[0]) ** 2 - ((EYE_Y + dy - y) / ORB[1]) ** 2)]
      eyes.add(ball(...on(-0.0042, 0.0046), 0.0021, 0.0023, 0.0006), () => rgb(0xfff4e6), { glow: 0.55, shade: 4 }, whole)
      // 속눈썹의 선: 눈꺼풀의 끝을 따라 눕는다
      const edge = [0.02, 0.2, 0.4, 0.6, 0.8, 0.98].map((t): V3 => {
        const a = lerp(-w, w, t)
        const at: V3 = [side * (ex + a), EYE_Y + tilt * a + up * Math.max(0, 1 - (a / w) ** 2) ** 0.75 + 0.0008, 0]
        return plus(hit(lidded, at, [0, 0, 1], 0.26), [0, 0, 1], 0.0002)
      })
      eyes.tube(edge, (t) => 0.0021 * (0.35 + 0.65 * Math.sin(Math.PI * clamp(0.12 + t * 0.8))), { sides: 6, seg: 24, grain: GRAIN.plain, color: () => rgb(0x1a0f0a), gloss: 0.15 }, whole)
    })
    return eyes.bake()
  },

  /** 눈썹 밑의 옅은 그늘, 눈꺼풀의 끝, 깎은 자리의 까칠한 점 */
  tint(l, s, arch, hair) {
    const open = slit(l)
    const { from = 0.022, thick, color } = l.brow
    const [BROW, EDGE, STUBBLE] = [color === undefined ? hair : rgb(color), rgb(0xa86a58), rgb(0x4a352a)]
    return (c, x, y, z) => {
      if (z < 0.04) return c
      const a = Math.abs(x)
      const t = (a - from) / (0.1 - from)
      const off = Math.abs(y - arch(clamp(t))) / (0.0095 * thick)
      c = mix(c, BROW, 0.5 * smoothstep(1.25, 0.35, off) * smoothstep(-0.06, 0.12, t) * smoothstep(1.02, 0.75, t))
      const rim = open(x, y)
      if (rim < 0.0022) c = mix(c, EDGE, smoothstep(0.0022, 0.0002, rim) * 0.7)
      if (l.beard) return c
      const jaw = clamp(-s.aboveBeard(x, y, z) * 30) * smoothstep(0.0, 0.004, s.lips.d(x, y, z))
      return mix(c, STUBBLE, jaw * l.stubble * (0.16 + 0.24 * smoothstep(0.4, 0.8, noise(x * 760, y * 760, z * 760, 8))))
    }
  },

  brow(h, l, onFace, arch, dark) {
    const R = rng(5)
    const color = dark.map((v) => v * 2)
    const { from = 0.022, thick } = l.brow
    const whole = () => [[B.head, 1]] as [number, number][]
    for (const side of SIDES)
      for (let i = 0; i < 340; i++) {
        const t = (i + R()) / 340
        // 가장자리로 갈수록 성기다
        const row = R() + R() - 1
        const tall = 0.0082 * thick * Math.sin(Math.PI * clamp(0.16 + t * 0.8)) ** 0.7
        const [x, y] = [lerp(from - 0.002, 0.094, t), arch(t * 0.94) + row * tall]
        // 안쪽 끝은 위로 서고, 가운데는 옆으로, 바깥 끝은 아래로 눕는다. 위아래의 털이 가운데로 모인다
        const [up, long] = [lerp(1.1, -0.38, smoothstep(0, 0.3, t)) - row * 0.35 + (R() - 0.5) * 0.3, (0.009 + R() * 0.006) * lerp(0.7, 1, smoothstep(0, 0.2, t)) * lerp(1, 0.5, smoothstep(0.65, 1, t))]
        const dir = Math.hypot(1, up)
        const pts = [0, 0.35, 0.7, 1].map((k): V3 => plus(onFace(side * (x + (long * k) / dir), y + (long * k * up) / dir), [0, 0, 1], 0.0004 + 0.003 * Math.sin(k * 2.6)))
        const bright = 0.7 + R() * 0.8
        h.tube(pts, (k) => 0.00085 * thick ** 0.5 * (1 - k * 0.8), { sides: 4, seg: 5, out: [0, 0, 1], grain: GRAIN.plain, color: () => color.map((v) => v * bright), gloss: 0.3 }, whole)
      }
  },

  /** 귀 앞까지 올려 구레나룻과 잇고, 볼의 가장자리로 갈수록 성기다 */
  beard(h, l, s) {
    const [DARK, LIGHT, R] = [rgb(l.dark), rgb(l.light), rng(9)]
    const from: V3 = [0, -0.085, 0.01]
    const [noseY, mouthY] = [l.nose.y, l.mouth.y ?? -0.108]
    /** 코 밑에서 벗어난 만큼, 그리고 수염이 나는 데에서 벗어난 만큼. 입술은 비운다 */
    const lipward = (x: number, y: number) => Math.max(Math.abs(x) - 0.058, y - noseY + 0.014, mouthY + 0.008 - y)
    const away = (x: number, y: number, z: number) => Math.max(Math.min(Math.max(s.aboveBeard(x, y, z), -0.2 - y), z > 0.09 ? lipward(x, y) : 1), 0.0035 - s.lips.d(x, y, z), 0.1 - z - Math.abs(x), Math.abs(x) - 0.15)
    for (let i = 0; i < 12000; i++) {
      // 넷에 하나는 코 밑에 심는다
      const [turn, up] = [R() * 3.5 - 1.75, R() * 1.65 - 1]
      const flat = Math.sqrt(1 - up * up)
      const p = hit(s.face, from, i % 4 ? [Math.sin(turn) * flat, up, Math.cos(turn) * flat] : unit([(R() - 0.5) * 0.12, lerp(mouthY + 0.004, noseY - 0.012, R()) - from[1], 0.135]), 0.24)
      if (away(...p) > -0.002) continue
      const thick = smoothstep(0, -0.026, away(...p))
      if (R() > 0.08 + 0.92 * thick) continue
      const out = slope(s.face, p)
      if (out[1] > 0.9) continue
      // 콧수염은 가운데에서 갈라지고, 턱의 털은 조금씩 엇갈린다
      const drift = (noise(p[0] * 44, p[1] * 44, p[2] * 44, 5) - 0.5) * 1.7 + (R() - 0.5) * 0.45
      const down = unit(lipward(p[0], p[1]) < 0 && p[2] > 0.09 ? [clamp(p[0] / 0.02, -1, 1) * 0.9 + drift * 0.4, -0.7, 0.1] : [p[0] * 2 + drift, -1, 0.15 + drift * 0.3])
      // 턱 밑까지 덮는다: 깃을 낮춰 자리가 있다
      const [long, bright] = [0.022 * (0.45 + 1.15 * R() ** 1.4) * (i % 4 ? 1 : 0.8) * lerp(0.45, 1, thick), 1 + (R() - 0.5) * 0.9]
      h.tube([plus(p, out, -0.002), plus(plus(p, out, 0.008), down, long * 0.5), plus(plus(p, out, 0.007), down, long)], (t) => 0.0021 * smoothstep(-0.1, 0.3, t) * (1 - t * 0.8), {
        sides: 5, seg: 5, flat: 0.8, out, grain: GRAIN.plain, gloss: 0.25, color: (t) => mix(DARK, LIGHT, 0.08 + t * 0.5).map((v) => v * bright), ao: (t) => lerp(0.6, 1, t),
      }, () => [[B.head, 1]])
    }
  },

  /** 다발의 겉을 가는 털로 덮는다: 잎사귀가 아니라 머리카락으로 보인다 */
  strands(hair, pts, r, { flat, up, color, R, follow }) {
    const thick = r(0.35)
    const n = Math.round(clamp(thick * 700, 4, 11))
    const last = pts.length - 1
    const frames = pts.map((p, j) => {
      const along = unit(plus(pts[Math.min(last, j + 1)]!, pts[Math.max(0, j - 1)]!, -1))
      const side = unit(cross(along, up(p)))
      return { p, side, out: cross(side, along), r: r(j / last) }
    })
    for (let i = 0; i < n; i++) {
      const a = (((i + 0.5) / n) * 2 - 1) * 1.5 + (R() - 0.5) * 0.3
      // 다발의 가운데는 밝고 옆은 어둡다: 털 하나하나보다 굵직한 다발이 먼저 읽힌다
      const [end, fray, high, bright] = [0.86 + R() * 0.14, (R() - 0.5) * 0.5 * thick, 1.02 + R() * 0.12, lerp(0.42, 1.3, Math.cos(a) ** 1.2) * (0.86 + R() * 0.28)]
      const line = frames.map(({ p, side, out, r }, j) => plus(plus(p, side, r * Math.sin(a) + fray * (j / last) ** 3), out, r * flat * Math.cos(a) * high))
      // 뿌리는 저마다 다른 자리에서 가늘게 솟는다
      const [w, from] = [((thick * 1.7) / n) * (0.8 + R() * 0.5), R() * 0.2]
      hair.tube(line, (t) => (t < end ? w * smoothstep(from - 0.05, from + 0.2, t) * (1 - 0.8 * (t / end) ** 2.6) + 0.00004 : 0.00004), {
        sides: 4, seg: Math.max(8, last * 2), flat: 0.85, out: frames[0]!.out, grain: GRAIN.plain, gloss: 0.28, color: (t) => color(t).map((v) => v * bright), ao: (t) => lerp(0.5, 1, clamp(t * 1.7)),
      }, follow)
    }
  },
}

// ===== 크게 볼 때의 머리 모양 =====
// 놀 때의 모양(heads.ts)을 따르되 큰 다발에 가는 가닥을 섞는다. 굵기가 고르고, 귀를 덮고, 나는 금이 두꺼우면 얹은 머리로 보인다
type Cut = (c: Comb) => void
const swell = (t: number) => Math.sin(clamp(t) * 1.57)
/** 귀를 덮을 자리에 났나 (0~1): 짧게 쳐서 뒤로 넘겨 귀를 드러낸다 */
const overEar = (p: V3) => smoothstep(0.1, 0.122, Math.abs(p[0])) * smoothstep(0.115, 0.085, p[1]) * smoothstep(-0.08, -0.055, p[2]) * smoothstep(0.055, 0.035, p[2])

/** 이마와 관자놀이에서 머리털이 나는 금을 흐리는 잔털. 귀 뒤에서는 뻗친 털로 보이므로 심지 않는다 */
const edge = ({ R, roots, strand, above, skull }: Comb, long: number, to: (root: V3) => V3) =>
  roots(16000, (p) => {
    if (above(p) > 0.02 || p[2] < 0.01) return
    const [out, f, l] = [slope(skull, p), unit(to(p)), long * (0.9 + R() * 0.8)]
    strand([p, plus(plus(p, out, 0.004 + 0.28 * l), f, 0.5 * l), plus(plus(p, out, 0.004 + 0.38 * l), f, 1.1 * l)], (t) => 0.0015 * (1 - t * 0.8), { sides: 5, seg: 4, flat: 1 })
  })

/** 관자놀이의 각진 모서리를 둥글게 메우는 잔털. up 은 눕는 방향이 위로 들린 만큼 */
const corners = ({ R, face, strand }: Comb, up: number) => {
  for (let i = 0; i < 1500; i++) {
    const [side, u, v] = [i % 2 ? 1 : -1, R(), R()]
    if ((1 - u) ** 2 + (1 - v) ** 2 < 1 - 0.25 * R()) continue
    const a = 1.06 - 0.26 * u
    const y = 0.133 - 0.03 * smoothstep(0.45, 1.02, a) - 0.055 * v
    const p = hit(face, [0, y, -0.015], [side * Math.sin(a), 0, Math.cos(a)], 0.24)
    const [out, long] = [slope(face, p), 0.014 + R() * 0.012]
    const f = unit([side * 0.8, up, -1])
    strand([p, plus(plus(p, out, 0.002 + 0.2 * long), f, 0.5 * long), plus(plus(p, out, 0.003 + 0.25 * long), f, 1.1 * long)], (t) => 0.0014 * (1 - t * 0.8), { sides: 4, seg: 4, flat: 1 })
  }
}

/** 귀 앞으로 low 까지 내려오며 살로 스미는 구레나룻 */
const burns = ({ R, face, strand }: Comb, low: number) => {
  for (let i = 0; i < 3800; i++) {
    const [side, a, y] = [i % 2 ? 1 : -1, 1 + R() * 0.38, lerp(low, 0.05, R())]
    // 아래로 갈수록 좁고 성기다
    const deep = smoothstep(0.03, low, y)
    if (R() < deep ** 1.2 || Math.abs(a - 1.24) > lerp(0.2, 0.08, deep) * (0.7 + R() * 0.5)) continue
    const p = hit(face, [0, y, -0.015], [side * Math.sin(a), 0, Math.cos(a)], 0.24)
    // 귀에는 심지 않는다
    if (p[2] < 0.02) continue
    const [out, long] = [slope(face, p), (0.011 + R() * 0.006) * lerp(1, 0.5, deep)]
    const down = unit([0, -1, -0.35 + (R() - 0.5) * 0.4])
    const along = unit(plus(down, out, -dot(down, out)))
    strand([p, plus(plus(p, out, 0.0016), along, long * 0.5), plus(plus(p, out, 0.0012), along, long)], (t) => 0.0012 * (1 - t * 0.75), { sides: 4, seg: 4, flat: 1 })
  }
}

/** 1. 빗지 않은 더벅머리: 굵은 다발이 가마에서 앞과 옆으로 흘러내리고, 이웃한 다발은 함께 굽는다. 저마다 딴 데로 뻗으면 볏짚으로 보인다 */
const tousled: Cut = (c) => {
  const { R, roots, lock, above } = c
  const comb = (root: V3, dir: V3, r: number, wild: number) => {
    const near = (seed: number) => noise(root[0] * 22 + 9, root[1] * 22 + 9, root[2] * 22 + 9, seed) - 0.5
    const [stray, ear, rim, turn] = [near(3) * 1.1 + (R() - 0.5) * wild, overEar(root), smoothstep(0.03, 0, above(root)), near(5) * 6 + R() * 1.2]
    const long = ((dir[2] > 0.3 ? 0.05 : 0.062) + R() * 0.052) * (1 - 0.35 * smoothstep(-0.02, -0.08, root[1])) * (1 - 0.85 * ear)
    lock(root, (t) => [dir[0] * 0.8 + 0.34 + stray + 0.42 * Math.sin(t * 5 + turn), -0.55 * (1 - dir[1]) - 0.12 - t * 0.35 + 0.2 * Math.cos(t * 4 + turn), dir[2] * 0.8 + (dir[2] > -0.2 ? 0.3 : -0.2) - stray * 0.6 - ear * 1.2], long, r * (1 - 0.45 * Math.max(ear, rim)), { lift: (t) => 0.004 + (0.018 - 0.011 * Math.max(ear, rim)) * swell(t * 1.5) - 0.004 * t })
  }
  roots(360, (root, dir) => {
    // 이마의 금에서 난 것은 셋에 하나를 비운다
    if (root[2] > 0.03 && above(root) < 0.03 && R() < 0.35) return
    comb(root, dir, 0.0075 + 0.0085 * R(), 0.45)
  })
  // 굵은 다발 사이로 맨바탕이 드러나지 않게 가는 가닥으로 메운다. 귀에는 걸치지 않는다
  roots(900, (root, dir) => overEar(root) < 0.2 && comb(root, dir, 0.0018 + R() * 0.0026, 0.9))
  edge(c, 0.02, (p) => [p[0] * 3 + 0.3, -0.7, 0.4])
  burns(c, -0.045)
}

/** 2번의 옆가르마에서 벗어난 만큼 (긴 머리 쪽이 양수). 뒤로 가면 가마에서 사라진다 */
const sidePart = (x: number, z: number) => x + 0.074 + 0.005 * Math.sin(z * 40) + 0.0015 * Math.sin(z * 150) + 0.12 * smoothstep(-0.04, -0.1, z)

/** 가르마에서부터 양쪽으로 나란히 눕는 가는 털의 뿌리. 금에 가까울수록 빽빽하다 */
const along = ({ R, skull, above }: Comb, count: number, from: number, to: number, line: (z: number) => number, each: (root: V3) => void) => {
  for (let i = 0; i < count; i++) {
    const z = lerp(from, to, R())
    const p = hit(skull, [line(z) + (i % 2 ? 1 : -1) * (0.0006 + 0.012 * R() ** 2), 0.06, z], [0, 1, 0], 0.24)
    if (above(p) > 0.001) each(p)
  }
}

/** 2. 옆은 짧고, 옆가르마에서 솟은 긴 머리를 왼쪽으로 쓸어 넘겼다. 가르마가 안 보이면 머리 한 장을 덮은 것 같다 */
const swept: Cut = (c) => {
  const { R, roots, lock, above } = c
  // 짧은 옆과 긴 위가 한 줄로 갈리면 뚜껑으로 보인다
  const tall = (p: V3) => sidePart(p[0], p[2]) > 0 && p[1] > 0.106 - 0.03 * smoothstep(0, -0.12, p[2]) + 0.05 * (noise(p[0] * 60, p[1] * 60, p[2] * 60, 7) - 0.5)
  const short = (root: V3, r: number) => {
    if (tall(root)) return
    // 가르마 밑의 짧은 머리는 옆으로 누워 내려가고, 관자놀이에서는 뒤로 눕는다
    const [ear, temple, top] = [overEar(root), smoothstep(0.03, 0.07, root[2]) * smoothstep(0.08, 0.11, root[1]), smoothstep(0.1, 0.14, root[1])]
    lock(root, () => [root[0] * 0.6 + Math.sign(root[0]) * 0.8 * top, -1, 0.15 - smoothstep(-0.02, 0.05, root[2]) * 0.5 - ear - 0.8 * temple], (0.026 + R() * 0.024) * (1 - 0.4 * ear), r, { lift: (t) => 0.003 + 0.004 * t, seg: 3, sides: 4, stick: 1 })
  }
  roots(380, (root) => short(root, 0.004 + R() * 0.007))
  roots(1500, (root) => root[0] < -0.06 && root[1] > 0.08 && short(root, 0.0016 + R() * 0.0026))
  const sweep = (root: V3, r: number, wild: number) => {
    if (!tall(root)) return
    // 이마 가운데의 금에서는 굵은 다발이 나지 않는다: 한 갈래만 따로 붙인 것으로 보인다
    if (r > 0.005 && root[0] > -0.05 && root[2] > 0.05 && above(root) < 0.02) return
    const front = smoothstep(-0.04, 0.11, root[2])
    // 넘기는 쪽의 반대편 이마에서는 위로 솟았다가 넘어간다
    const rim = Math.max(smoothstep(0.035, 0, above(root)) * smoothstep(0.03, -0.05, root[0]), 0.8 * smoothstep(0.03, 0, sidePart(root[0], root[2])))
    const [stray, turn] = [(R() - 0.5) * wild, R() * 6.28]
    // 끝은 저마다 다른 데서 끝나고, 조금씩 앞뒤로 갈라진다
    lock(root, (t, p) => {
      const [down, up] = [smoothstep(0.05, 0.13, p[0]), rim * clamp(1 - t * 3)]
      return [1 - 0.9 * down - 0.6 * up, -0.15 - t * 0.9 * front - 1.6 * down + 1.1 * up, -0.4 + 0.75 * front + 0.22 * Math.sin(t * 5 + root[2] * 30) - t * 0.3 + stray + 0.5 * t * Math.sin(turn) - 0.9 * up]
    }, 0.066 + R() * 0.1 + 0.02 * front * smoothstep(-0.12, 0.06, root[0]), r, { lift: (t) => 0.005 + (0.032 - 0.025 * rim) * swell(t * 1.35) * (0.65 + 0.35 * front) * (1 - lerp(0.35, 0.55, front) * smoothstep(0.5, 1, t)) * smoothstep(-0.004, 0.03, sidePart(root[0], root[2]) + t * 0.09), stick: 0.8, sprout: 0.3 })
  }
  roots(310, (root) => sweep(root, 0.0055 + 0.0095 * R(), 0.35))
  roots(820, (root) => sweep(root, 0.0018 + 0.0024 * R(), 0.9))
  along(c, 1500, -0.07, 0.11, (z) => -sidePart(0, z), (root) => (tall(root) ? sweep(root, 0.0014 + R() * 0.0016, 0.5) : short(root, 0.0014 + R() * 0.0014)))
  // 넘기는 쪽으로 눕고, 옆에서는 드리운 머리 밑에 눕는다
  edge(c, 0.02, (p) => (p[0] > 0.09 ? [0.1, -1, -0.1] : sidePart(p[0], p[2]) < 0 ? [-0.5, -0.5, -1] : [1 + (R() - 0.5) * 1.2, 0.45 + (R() - 0.5), -0.7]))
  corners(c, -0.4)
  burns(c, -0.035)
}

/** 3. 뒤로 넘긴 굽슬한 머리. 가는 가닥 몇이 이마로 떨어진다 */
const windblown: Cut = (c) => {
  const { R, roots, root: at, lock } = c
  const blow = (root: V3, r: number, wild: number) => {
    // 귀 둘레는 짧고 가늘게 눕는다
    const [front, ear] = [smoothstep(-0.02, 0.12, root[2]), smoothstep(0.095, 0.12, Math.abs(root[0])) * smoothstep(0.13, 0.09, root[1]) * smoothstep(-0.09, -0.06, root[2])]
    const [wave, stray] = [root[0] * 34 + R(), (R() - 0.5) * wild * (1 - 0.6 * ear)]
    lock(root, (t) => [root[0] * 2 * (1 - 0.7 * ear) + 0.3 * (1 - ear) + stray + 0.42 * (1 - 0.6 * ear) * Math.sin(t * 6.5 + wave), -0.1 - (1 - front) * 0.8 - t * 0.35 + ear * 0.2, -0.9], (0.085 + R() * 0.055 - (root[1] < 0.02 ? 0.035 : 0)) * (1 - 0.5 * ear), r * (1 - 0.55 * ear), { lift: (t) => 0.004 + (0.01 + 0.022 * front) * swell(t * 1.6) * (1 - 0.8 * ear) + t * 0.01 * (1 - ear), stick: 0.75 + 0.25 * ear })
  }
  roots(330, (root) => blow(root, 0.0055 + R() * 0.0085, 0.55))
  roots(760, (root) => blow(root, 0.0018 + R() * 0.0022, 1.1))
  for (const [a, long, lean, bend] of [[-0.17, 0.095, -0.35, 0.5], [0.04, 0.145, -0.05, -0.55], [0.24, 0.105, 0.3, 0.6]] as const)
    for (let i = 0; i < 15; i++) {
      const [off, stray, reach] = [(R() - 0.5) * 0.17, (R() - 0.5) * 0.12, long * (0.72 + R() * 0.36)]
      // 넘긴 머리의 위에서 갈라져 나와 금을 넘어 흘러내린다: 금에서 나면 따로 붙인 술로 보인다. 한 갈래의 털은 끝으로 모이며 한쪽으로 휜다: 나란하면 빗살로 보인다
      const from = at([Math.sin(a + off) * 0.8, 0.95 + R() * 0.14, Math.cos(a + off) * 0.8])
      const gather = (-2.6 * off * 0.15) / reach
      lock(from, (t) => [0.75 - t * 0.5 + lean + stray + bend * Math.sin(t * 4.2) + gather * smoothstep(0.25, 0.8, t), 0.35 - t * 1.7, 0.8 - t * 0.9], reach, i < 3 ? 0.0056 : 0.0014 + R() * 0.0016, { lift: (t) => 0.012 + 0.03 * swell(t * 2.6) * (1 - 0.8 * smoothstep(0.4, 0.9, t)), stick: 1 })
    }
  edge(c, 0.024, (p) => [p[0] * 3, 0.5, -1.1])
  burns(c, -0.04)
}

/** 귀 위와 귀 뒤인가 (0~1) */
const byEar = (x: number, z: number) => smoothstep(0.1, 0.13, Math.abs(x)) * smoothstep(0.04, 0.02, z)
/** 4번의 금이 스미는 폭: 이마에서는 짧고 관자놀이에서는 길다. 이마에서도 길면 숱이 빠진 머리로, 귀 위에서도 길면 허옇게 빈 자리로 보인다 */
const fade = (x: number, z: number) => lerp(lerp(0.026, 0.06, smoothstep(0.085, 0.125, Math.abs(x))), 0.012, byEar(x, z))
/** 4. 바짝 깎은 머리: 나는 금으로 갈수록 성기고 짧고 가늘어 살이 비친다 (fade) */
const cropped: Cut = ({ R, roots, strand, above, skull }) => {
  const flow = (p: V3): V3 => [p[0] * 2 + 0.2, -0.4, 0.8 - Math.abs(p[0]) * 3]
  roots(21000, (p) => {
    // 옆에서는 아래로 갈수록 더 바짝 깎았다
    const side = smoothstep(0.1, 0.13, Math.abs(p[0])) * smoothstep(0.13, 0.03, p[1])
    const thick = smoothstep(-0.004, fade(p[0], p[2]), above(p) + 0.012 * (noise(p[0] * 70, p[1] * 70, p[2] * 70, 6) - 0.5)) * (1 - 0.5 * side)
    if (R() > 0.3 + 0.7 * thick) return
    const [out, along, long] = [slope(skull, p), unit(flow(p)), (0.0045 + R() * 0.0045 + 0.004 * thick) * (0.5 + 0.5 * thick)]
    // 털이 눕는 쪽은 자리마다 조금씩 다르다
    // 이마 위의 털은 보는 쪽으로 누워 점으로만 보인다: 서로 엇갈려야 살이 덮인다
    const cross2 = lerp(0.5, 2.6, smoothstep(0.05, 0.09, p[2]) * smoothstep(0.1, 0.05, Math.abs(p[0])))
    const to = unit(plus(along, cross(out, along), (noise(p[0] * 26, p[1] * 26, p[2] * 26, 4) - 0.5) * 1.3 + (R() - 0.5) * cross2))
    const top = 0.0012 + 0.0058 * thick + 0.3 * long
    strand([p, plus(plus(p, out, top), to, 0.6 * long), plus(plus(p, out, top), to, 1.25 * long)], (t) => (0.00045 + 0.00145 * thick) * (1 - t * 0.7), { sides: 4, seg: 4, flat: 0.9, bright: 1.15 })
  })
}

/** 5. 짧은 곱슬: 굵은 고리가 덩어리마다 높이를 달리해 겉선이 울퉁불퉁하고, 옆과 이마와 귀 둘레로 갈수록 얇다. 두께가 고르면 털모자로 보인다 */
const curly: Cut = (c) => {
  const { R, roots, strand, above, skull, face } = c
  const curl = (root: V3, dir: V3, thick: number, out = slope(skull, root), small = 1 - 0.55 * Math.max(overEar(root), smoothstep(0.045, 0, above(root))), reach = 1) => {
    const ear = overEar(root)
    const to: V3 = [dir[0] * 0.9 + 0.15 + (R() - 0.5) * 1.1, -0.5 - R() * 0.4, dir[2] * 0.9 + 0.1 + (R() - 0.5) * 1.1 - ear]
    const along = unit(plus(to, out, -dot(to, out)))
    const across = cross(out, along)
    const lump = smoothstep(0.3, 0.72, noise(root[0] * 34 + 5, root[1] * 34 + 5, root[2] * 34 + 5, 11))
    const nape = smoothstep(0.05, 0, root[1])
    const high = (1 - 0.65 * nape) * lerp(0.03, 0.013, smoothstep(0.1, 0.14, Math.abs(root[0]))) * lerp(0.55, 1.35, lump) * (thick < 1 ? 0.8 : 1)
    const [long, turn, wave, wide, r] = [(0.03 + R() * 0.042) * (1 - 0.4 * ear) * reach, R() * 6.28, 6 + R() * 6, (0.005 + R() * 0.01) * Math.sqrt(small) * (1 - 0.5 * nape), thick * (0.003 + 0.01 * R() ** 2) * small]
    strand(
      Array.from({ length: 11 }, (_, i): V3 => {
        const t = i / 10
        return plus(plus(plus(root, along, long * t), out, 0.003 + (high * swell(t * 1.5) - 0.012 * smoothstep(0.7, 1, t)) * small), across, wide * Math.sin(t * wave + turn) * (0.4 + 0.6 * t))
      }),
      (t) => r * (t < 0.2 ? 0.7 + t * 1.5 : 1 - ((t - 0.2) / 0.8) ** 1.6 * 0.9),
      { sides: 5, seg: 11, flat: 0.75 },
    )
  }
  roots(520, (root, dir) => {
    if (root[2] > 0.03 && above(root) < 0.025 && R() < 0.4) return
    curl(root, dir, 1.1)
  })
  // 굵은 고리만 있으면 털실로 보인다: 가는 고리를 많이 섞는다
  roots(1900, (root, dir) => curl(root, dir, 0.22 + R() * 0.25))
  // 이마의 잔털도 작은 곱슬이다: 곧은 털이 나오면 굵은 고리와 따로 논다
  roots(9000, (root, dir) => {
    if (root[2] > 0.03 && above(root) < 0.014 && R() < 0.42) curl(root, dir, 0.3 + R() * 0.2, slope(skull, root), 0.42, 0.36 + R() * 0.3)
  })
  // 구레나룻도 작은 곱슬이다. 아래로 갈수록 성기다
  for (let i = 0; i < 3600; i++) {
    const [side, a, y] = [i % 2 ? 1 : -1, 1.04 + R() * 0.3, lerp(-0.035, 0.085, R())]
    const dir: V3 = [side * Math.sin(a), 0, Math.cos(a)]
    const p = hit(face, [0, y, -0.015], dir, 0.24)
    if (p[2] < 0.02 || R() > smoothstep(-0.045, 0.045, y) ** 1.6 || a < 1.05 + 0.2 * smoothstep(0.05, -0.03, y) + R() * 0.1) continue
    curl(p, dir, 0.4, slope(face, p), lerp(0.35, 0.75, smoothstep(-0.01, 0.03, y)), 0.45)
  }
}

/** 6. 뒤로 묶은 머리. 잔머리는 관자놀이에서 뺨을 타고 내려온다 */
const tied: Cut = (c) => {
  const { R, roots, root: at, lock, strand } = c
  const knot: V3 = [0.01, -0.01, -0.185]
  const pull = (root: V3, r: number, wild: number) => {
    const [far, stray, turn] = [Math.hypot(knot[0] - root[0], knot[1] - root[1], knot[2] - root[2]), (R() - 0.5) * wild, R() * 6]
    lock(root, (t, p) => [knot[0] - p[0] + root[0] * 0.35 + stray + 0.05 * Math.sin(t * 6 + turn), knot[1] - p[1] + 0.06, knot[2] - p[2] - 0.05], Math.min(0.2, far * 1.15), r, { lift: (t) => 0.004 + 0.012 * swell(t * 1.6), tip: 0.3, stick: 1 })
  }
  roots(300, (root) => pull(root, 0.0065 + R() * 0.0085, 0.1))
  roots(520, (root) => pull(root, 0.002 + R() * 0.0022, 0.16))
  // 묶은 끝: 굵은 가닥 열둘에 가는 가닥을 섞고, 저마다 다른 데서 가늘어진다
  for (let i = 0; i < 170; i++) {
    const [turn, wide, long] = [i * 2.4, 0.028 * Math.sqrt((i + 0.5) / 170), 0.62 + R() * 0.55]
    const [x, y, r] = [Math.cos(turn) * wide, Math.sin(turn) * wide, i % 6 ? 0.002 + R() * 0.0026 : 0.0115]
    // 갈래마다 함께 굽는다
    const bend = 0.011 * Math.sin((i % 9) * 2.1 + 0.8)
    strand([[knot[0] + x * 0.5, knot[1] + y * 0.5, knot[2] + 0.02], [0.05 + x, -0.035 + y + bend * 0.5, -0.205], [0.11 + x * 1.7 + bend, -0.085 * long + y * 1.2, -0.16 + bend], [0.148 + x * 1.8 - bend, Math.max(-0.128 * long + y * 0.6, -0.12), -0.085 - y + bend]], (t) => r * (1 - t ** 1.8 * 0.93), { seg: 7, bright: 0.68 })
  }
  for (let i = 0; i < 30; i++) {
    const side = i % 5 < 3 ? 1 : -1
    const [a, turn] = [side * (0.5 + R() * 0.45), R() * 6]
    lock(at([Math.sin(a) * 0.8, 0.58 + R() * 0.14, Math.cos(a) * 0.8]), (t, p) => [side * (Math.abs(p[0]) < 0.122 ? 1.1 : -0.1), -0.8 - t, 0.05 - t * 0.25 + 0.3 * Math.sin(t * 6 + turn)], 0.07 + R() * 0.1, i % 6 ? 0.0018 + R() * 0.0018 : 0.006, { lift: (t) => 0.003 + 0.008 * swell(t * 1.8), fall: -0.1, long: true })
  }
  edge({ ...c, above: (p) => (Math.abs(p[0]) > 0.096 && R() < 0.65 ? 1 : c.above(p)) }, 0.02, (p) => [p[0] * 1.5, 0.15, -1.3])
  burns(c, -0.05)
}

/** 7번의 가르마가 지나는 x: 손으로 탄 것이라 곧지 않다 */
const PART = -0.05
const parting = (z: number) => PART + 0.007 * Math.sin(z * 34) + 0.0026 * Math.sin(z * 92 + 1) + 0.001 * Math.sin(z * 260)

/** 7. 가르마를 타 턱까지 드리운 짙은 머리: 굵은 다발이 가르마에서 솟아 넘어가고, 다발 사이가 깊고, 끝이 저마다 다른 데서 뾰족하다. 가는 털로 다 메우면 매끈한 한 판이 되어 가발로 보인다 */
const parted: Cut = (c) => {
  const { R, roots, lock, above } = c
  const drape = (root: V3, r: number, wild: number, over = 1, short = 1) => {
    const off = root[0] - parting(root[2])
    // over 가 -1 이면 금을 넘어 반대쪽으로 눕는다
    const side = off > 0 ? over : -over
    const [deep, back] = [above(root), smoothstep(0.02, -0.12, root[2])]
    /** 이마를 가르는 앞머리인가 (0~1) */
    const fringe = smoothstep(0.03, 0.07, root[2])
    // 나는 금에서는 낮게 눕는다
    const low = lerp(0.35, 1, smoothstep(0, 0.07, deep))
    const [wide, stray, turn, slack] = [0.084 + R() * 0.05, (R() - 0.5) * wild, R() * 1.4, 0.7 + R() * 0.7]
    const [lean, flick] = [R() < 0.2 ? 0.02 : 0.2 + R() * 0.45, R() < 0.45 ? R() : 0]
    // 앞이 짧고 뒤로 갈수록 길며, 끝은 저마다 다른 데서 끝난다
    const long = Math.max(0.07 + 0.05 * back, root[1] + 0.03 + 0.05 * back + Math.max(0, 0.13 - Math.abs(root[0])) * 0.62) * (lerp(0.55, 0.7, back) + lerp(0.56, 0.45, back) * R()) * short
    // 가르마에는 걸터앉지 않는다
    const from: V3 = [parting(root[2]) + side * Math.max(over * Math.abs(off), over * (0.0008 + 0.14 * r)), root[1], root[2]]
    lock(from, (t, p) => {
      const over = Math.abs(p[0]) < wide && p[2] > -0.1 ? 1 : 0.1
      const wave = 0.34 * Math.sin(t * 7 + turn)
      // 끝은 볼과 목으로 붙는다
      const top: V3 = [side * (over + 0.5 * flick * smoothstep(0.7, 1, t) - 0.4 * smoothstep(0, -0.07, p[1])) + stray * 0.3, -0.25 - 0.9 * (1 - over) - 0.6 * smoothstep(0.1, 0, p[1]), (over > 0.5 ? -0.28 : 0.1 - back * 0.4) + stray + wave]
      if (!fringe) return top
      // 가르마에서 멀어질수록 가파르게 내려온다
      const far = clamp((side * (p[0] - PART)) / (side > 0 ? 0.152 : 0.056))
      const down = slack * (side > 0 ? 1 : 1.9) * (0.12 + 1.3 * far * far) + 5 * smoothstep(0.8, 1, far)
      return between(top, [side + stray * 0.2, -down, 0.1 + stray * 0.4 + 0.3 * wave * far - lean * down * smoothstep(0.7, 1, far)], fringe)
    }, long, r, {
      // 가르마에서 멀어질수록 솟는다: 금에서 바로 솟으면 맞댄 판 두 장으로 보인다. 끝은 뺨에 붙는다
      lift: (t) => {
        const away = lerp(1, smoothstep(0, 0.075, Math.abs(off) + t * long * 0.85), smoothstep(-0.12, -0.05, root[2]))
        return 0.0012 + (0.002 + 0.003 * low) * away + 0.024 * low * (0.65 + 0.35 * slack) * away * swell(t * 2.4) * (1 - lerp(side > 0 ? 0.65 : 0.85, 0.9, back) * smoothstep(0.45, 1, t)) + 0.012 * flick * smoothstep(0.7, 1, t)
      },
      fall: lerp(-0.04, -0.12, back), tip: 0.05, seg: 7, long: true, bright: 0.72 + R() * 0.62, sprout: 0.3,
    })
  }
  /** 이마의 금에서는 굵은 다발이 나지 않는다: 살에서 성기게 돋아 안으로 갈수록 숱이 는다. 금부터 굵으면 판의 모서리로 보인다 */
  const bare = (root: V3) => root[2] > 0.03 && above(root) < 0.022
  roots(330, (root) => {
    if (!bare(root)) drape(root, 0.0085 + R() * 0.0075, 0.4)
  })
  /** 몇은 금을 넘는다: 정수리로 갈수록 많이 넘어 가르마가 저절로 스러진다 */
  const across = (root: V3) => (R() < lerp(0.45, 0.06, smoothstep(-0.03, 0.07, root[2])) ? -1 : 1)
  // 가르마에서 난 것은 굵고 길이가 저마다 다르다: 끝이 층층이 보여야 한 장으로 빗은 판이 되지 않는다
  roots(420, (root) => {
    if (Math.abs(root[0] - PART) < 0.032 && root[2] > -0.12 && !bare(root)) drape(root, 0.0085 + R() * 0.007, 0.45, Math.abs(root[0] - PART) < 0.012 ? across(root) : 1, 0.42 + 0.5 * R())
  })
  roots(420, (root) => drape(root, 0.0018 + R() * 0.0024, 0.9))
  // 몇 갈래는 다발에서 빠져나와 이마로 떨어진다: 이마를 지나는 끝이 매끈한 한 줄이면 판을 덮은 것 같다
  for (const [away, long, lean] of [[0.04, 0.05, 0.75], [0.066, 0.07, 0.6], [0.09, 0.08, 0.42], [-0.02, 0.05, 0.3]] as const)
    for (let i = 0; i < 11; i++) {
      const [x, stray, turn] = [PART + away + (R() - 0.5) * 0.022, (R() - 0.5) * 0.4, R() * 6]
      lock(c.root([x * 6.7, 0.64 + R() * 0.1, 0.84]), (t) => [Math.sign(away) * lean + stray, -0.75 - 0.4 * t, 0.3 + 0.16 * Math.sin(t * 5 + turn)], long * (0.5 + R() * 0.7), i ? 0.0011 + R() * 0.0013 : 0.0046, { lift: (t) => 0.007 + 0.009 * swell(t * 2) * (1 - 0.8 * t), long: true, fall: -0.1, tip: 0.03, bright: 0.8 + R() * 0.4 })
    }
  // 가르마의 금에서부터 가는 털이 나란히 눕는다
  along(c, 1500, -0.12, 0.13, parting, (root) => drape(root, 0.0014 + R() * 0.0014, 0.3, across(root)))
  // 이마의 금에서는 가는 올이 저마다 돋아 다발 밖으로 흩어지고, 그 사이에 잔털이 눕는다
  roots(9000, (root) => {
    if (root[2] < 0.03 || above(root) > 0.024 || R() > 0.16) return
    drape(root, 0.0011 + R() * 0.0012, 1.5)
  })
  roots(9000, (root) => {
    const off = root[0] - parting(root[2])
    if (root[2] < 0.03 || above(root) > 0.007 || Math.abs(off) < 0.012 || R() > 0.55) return
    const [out, long, side] = [slope(c.skull, root), 0.007 + R() * 0.011, Math.sign(off)]
    const f = unit([side * (0.7 + R() * 0.6), -0.7 + (R() - 0.5) * 1.1, 0.2])
    c.strand([root, plus(plus(root, out, 0.0012 + 0.1 * long), f, 0.5 * long), plus(plus(root, out, 0.001 + 0.12 * long), f, 1.1 * long)], (t) => 0.0009 * (1 - t * 0.8), { sides: 4, seg: 4, flat: 1 })
  })
  // 잔털은 관자놀이에만 눕힌다: 가르마 앞에서는 이마에 그은 금으로 보인다
  edge({ ...c, above: (p) => (Math.abs(p[0]) < 0.085 ? 1 : above(p)) }, 0.016, (p) => [Math.sign(p[0]) * 0.05, -1, -0.1])
  burns(c, -0.035)
}

/** 8. 뒤로 뻗은 갈기: 끝은 저마다 다른 데서 가늘어지며 목으로 내려앉는다 */
const maned: Cut = (c) => {
  const { R, roots, lock, above } = c
  const mane = (root: V3, r: number, wild: number) => {
    const [front, stray, rim] = [smoothstep(-0.06, 0.12, root[2]), (R() - 0.5) * wild, smoothstep(0.04, 0, above(root))]
    lock(root, (t) => [root[0] * 3.2 + Math.sign(root[0] || 1) * 0.12 + 0.2 * Math.sin(t * 6 + root[1] * 40) + stray, 0.12 - (1 - front) * 0.7 - t * 0.45 - 1.3 * smoothstep(0.45, 1, t), -0.85 + 0.45 * smoothstep(0.55, 1, t)], 0.1 + R() * 0.1, r * (1 - 0.5 * rim), { lift: (t) => 0.004 + 0.002 * (1 - rim) + (0.022 + 0.03 * front) * (1 - 0.6 * rim) * swell(t * 1.5), stick: 0.62 })
  }
  roots(250, (root) => mane(root, 0.0085 + R() * 0.0125, 0.2))
  roots(620, (root) => mane(root, 0.0022 + R() * 0.0028, 0.8))
  edge(c, 0.024, (p) => [p[0] * 3, 0.5, -1.1])
  corners(c, 0.35)
}
const CUTS = [tousled, swept, windblown, cropped, curly, tied, parted, maned]

/** 촘촘히 심고 가닥을 하나하나 살린다 */
const CLOSEUP: Grade = { cell: 0.0021, base: 0.0045, many: 1.35, thick: 0.87, sides: 7, seg: 2, vary: 0.22, root: 0.5, tone: [0.12, 0.6], under: 0.18, round: 0.25, close }

/** 바짝 깎은 머리(4)는 바탕과 털의 색이 가깝다: 틈이 어두우면 구멍 난 천으로 보인다. 드리운 머리(7)는 귀를 덮으므로 귀를 빚지 않는다 */
const FINISH: Record<number, Partial<Grade>> = { 4: { under: 0.36, root: 0.8, vary: 0.16 }, 7: { under: 0.3, root: 0.85, close: { ...close, ears: () => [] } } }

// ===== 목깃 =====
// 놀 때는 턱이 염소 털 목깃(body.ts)에 묻힌다. 크게 보면 그것이 빛바랜 수염으로 보이므로, 옷의 목둘레를 따라 가늘게 두르고 털을 한 올씩 심는다
/** 놀 때의 깃이 놓인 자리와 숙인 각도 */
const [WAS, BOW] = [[0, 1.573, 0.026] as V3, 0.22]
const ringed = place(ring(0.1, 0.046), WAS, [BOW, 0, 0])

/** 몸에서 놀 때의 깃만 지운다. 옷은 붉고 깃은 밤색이라 색으로 갈린다. 팔의 살은 얼굴보다 허옇지 않게 누른다 */
export function bareNeck(body: Rigged): Rigged {
  const [pos, col] = [body.pos.slice(), body.col.slice()]
  for (let i = 0; i < pos.length; i += 3) if (Math.abs(ringed.d(pos[i]!, pos[i + 1]!, pos[i + 2]!)) < 0.03 && body.col[i]! < 2 * body.col[i + 1]!) pos.set(WAS, i)
  for (let i = 0; i < col.length; i += 3) if (col[i + 2]! > 0.09 && col[i]! < 2.6 * col[i + 1]! && col[i]! > 1.4 * col[i + 1]!) col.set([col[i]! * 0.74, col[i + 1]! * 0.68, col[i + 2]! * 0.64], i)
  return { ...body, pos, col }
}

/** 목둘레의 가는 염소 털 깃 */
function collar(doll: Doll) {
  const R = rng(31)
  const [ROOT, MID, TIP] = [rgb(0x4a3a2a), rgb(0x8d7556), rgb(0xd2bb94)]
  const chest = () => [[B.chest, 1]] as [number, number][]
  // 어깨에서 높고 가슴에서 낮은 목둘레 (앞이 0)
  const line = (a: number): V3 => [0.135 * Math.sin(a), 1.592 - 0.03 * Math.cos(a) - 0.01 * Math.cos(2 * a), 0.026 + 0.135 * Math.cos(a)]
  doll.tube(Array.from({ length: 49 }, (_, i) => line((i / 48) * 6.2832)), () => 0.013, { sides: 10, seg: 96, grain: GRAIN.plain, gloss: 0.05, color: () => ROOT, ao: () => 0.6 }, chest)
  for (let i = 0; i < 15000; i++) {
    const [a, b] = [R() * 6.2832, R() * 6.2832]
    const [on, level] = [line(a), [Math.sin(a), 0, Math.cos(a)] as V3]
    const out: V3 = [level[0] * Math.cos(b), Math.sin(b), level[2] * Math.cos(b)]
    // 멜빵 밑에서는 눌린다
    const high = 0.0135 - 0.009 * smoothstep(0.55, 0.72, Math.abs(level[0])) * smoothstep(-0.35, -0.1, level[2])
    const to = unit(plus([(R() - 0.5) * 2, (R() - 0.5) * 2 - 0.3, (R() - 0.5) * 2], out, 0.5))
    const [across, long, turn, bright] = [unit(cross(out, to)), 0.009 + R() * 0.011, R() * 6.28, 0.7 + R() * 0.6]
    const pts = Array.from({ length: 9 }, (_, j): V3 => plus(plus(plus(on, out, high + 0.004 * Math.sin(j * 0.4) + 0.0022 * Math.cos(j * 1.7 + turn)), to, (long * j) / 8), across, 0.0024 * Math.sin(j * 1.7 + turn)))
    doll.tube(pts, (t) => 0.0013 * (1 - t * 0.5), { sides: 4, seg: 12, out, grain: GRAIN.plain, gloss: 0.12, color: (t) => mix(mix(ROOT, MID, t * 2.5), TIP, (t - 0.35) * 1.4).map((v) => v * bright), ao: (t) => lerp(0.5, 1, t) }, chest)
  }
}

/** 숱: 귀 위에서는 금 아래까지 스민다. 머리털과 귀 사이로 허연 살이 띠로 남지 않는다 */
const usual = (deep: number, x: number, z: number) => smoothstep(-0.02 * byEar(x, z), 0.026, deep)
/** 0.36까지는 살에 스민 빛뿐이고, 그것을 넘으면 바탕이 살 위로 솟는다: 4번은 바짝 깎아 금에서부터 길게 스미다가 정수리에서 닫히고, 2번과 7번은 가르마를 따라 바탕이 얕다 */
const COVER: Record<number, Look['cover']> = {
  4: (deep, x, z) => 0.35 * smoothstep(-0.03 * byEar(x, z), fade(x, z), deep) + 0.65 * smoothstep(0.035, 0.075, deep),
  2: (deep, x, z) => {
    const off = Math.abs(sidePart(x, z)) / lerp(0.4, 1.2, noise(z * 120, 3, 7, 12))
    const skin = lerp(0.36, 0.22, smoothstep(0.0, 0.09, z) * lerp(0.6, 1, noise(z * 90, 5, 2, 14)))
    return usual(deep, x, z) * lerp(lerp(skin, 0.36, smoothstep(0.0006, 0.003, off)), 1, Math.max(smoothstep(-0.03, -0.08, z), smoothstep(0.03, 0.05, off)))
  },
  7: (deep, x, z) => {
    // 가르마의 살은 이마 쪽에서만 옅게 비치고, 정수리로 갈수록 가늘어져 털빛에 묻힌다: 끝까지 살빛이면 그은 금으로, 아주 안 보이면 두 덩어리를 맞댄 가발로 보인다
    const off = Math.abs(x - parting(z)) / (lerp(0.25, 1, smoothstep(0.02, 0.11, z)) * lerp(0.4, 1.3, noise(z * 120, 3, 7, 12)))
    const skin = lerp(0.38, 0.2, smoothstep(0.03, 0.115, z) * lerp(0.6, 1, noise(z * 90, 5, 2, 14)))
    return usual(deep, x, z) * lerp(lerp(skin, 0.36, smoothstep(0.0004, 0.003, off)), 1, Math.max(smoothstep(-0.04, -0.09, z), smoothstep(0.02, 0.045, off)))
  },
}

/** 크게 볼 때의 n번 머리 (1~8)와 목깃의 털 */
export function closeup(n: number): Doll {
  const doll = head({ ...LOOKS[n - 1]!, hair: CUTS[n - 1]!, cover: COVER[n] ?? usual }, { ...CLOSEUP, ...FINISH[n] })
  collar(doll)
  return doll
}
