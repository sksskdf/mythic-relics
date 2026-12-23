import { clamp, lerp, smoothstep, type V3 } from './models/clay'

/**
 * 주인공의 뼈와 걸음. 그림도 규칙도 모른다: 자리와 지난 시간을 받아 뼈마다의 행렬을 낸다.
 * 길이는 모델의 것이다(키 1.95). 앞이 +z, 왼손이 +x, 땅이 y=0, 방향(yaw)은 +z 가 0이고 +x 쪽으로 커진다.
 */

// ===== 셈 =====
/** 3×3 행렬 (가로줄부터) */
export type M3 = [number, number, number, number, number, number, number, number, number]
/** 돌리고 옮기기: p → m·p + t */
export interface Rigid {
  m: M3
  t: V3
}
/** 땅 위의 자리나 빠르기 */
export interface Flat {
  x: number
  z: number
}
const TURN = Math.PI * 2
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const unit = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}
export const blend = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
export const spin = (m: M3, v: V3): V3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]
export const times = (a: M3, b: M3): M3 => {
  const c = (i: 0 | 1 | 2) => spin(a, [b[i], b[(i + 3) as 3 | 4 | 5], b[(i + 6) as 6 | 7 | 8]])
  const [x, y, z] = [c(0), c(1), c(2)]
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]
}
export const flip = (m: M3): M3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]
/** x → y → z 차례로 돌린다. x 가 음수면 팔다리가 앞으로 간다 */
export const euler = ([a, b, c]: V3): M3 => {
  const [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)] as const
  return [cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa, sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa, -sb, cb * sa, cb * ca]
}
export const apply = (r: Rigid, p: V3): V3 => add(spin(r.m, p), r.t)
/** from 에 있던 것을 to 로 옮기며 그 둘레로 돌린다 */
const hinge = (m: M3, from: V3, to: V3): Rigid => ({ m, t: add(to, spin(m, from), -1) })
/** 축과 굽는 쪽으로 세운 틀 */
const frame = (axis: V3, pole: V3): M3 => {
  const a = unit(axis)
  const b = unit(add(pole, a, -dot(pole, a)))
  const c = cross(a, b)
  return [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]]
}
/** 짧은 쪽으로 도는 각 */
export const angleTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))

/** 용수철: 목표를 따라가며 넘쳤다가 돌아온다 (damp 1이면 넘치지 않는다) */
export class Spring {
  v = 0
  constructor(
    private readonly hz: number,
    private readonly damp: number,
    public x = 0,
  ) {}
  step(to: number, dt: number) {
    const w = this.hz * TURN
    // 빳빳하거나 한 장이 길어도 튀지 않게 나눠 간다
    const n = Math.max(1, Math.ceil(dt * w * 2))
    for (let i = 0; i < n; i++) {
      this.v += ((w * w * (to - this.x) - 2 * this.damp * w * this.v) * dt) / n
      this.x += (this.v * dt) / n
    }
    return this.x
  }
  rest(x = 0) {
    this.x = x
    this.v = 0
  }
}

// ===== 뼈 =====
/** 뼈의 번호. 모델은 점마다 이 번호 넷과 몫을 갖고 온다. extra 넷은 등에 진 것이 제 부품을 따로 움직일 때 쓴다 */
export const B = { hip: 0, chest: 1, head: 2, armL: 3, foreL: 4, armR: 5, foreR: 6, legL: 7, shinL: 8, footL: 9, legR: 10, shinR: 11, footR: 12, pack: 13, extra1: 14, extra2: 15, extra3: 16, extra4: 17, hem1: 18, hem2: 19, hem3: 20, hem4: 21, handL: 22, handR: 23 } as const
export const BONE_COUNT = 24
/** 등에 진 것의 부품이 쓰는 뼈 */
export const EXTRAS = [B.extra1, B.extra2, B.extra3, B.extra4] as const

/** 선 자세에서 뼈가 도는 자리. 좌우는 s 로 가른다 (왼쪽 1, 오른쪽 -1) */
export const JOINT = {
  hip: [0, 0.9, 0] as V3,
  chest: [0, 1.08, 0] as V3,
  head: [0, 1.575, 0.025] as V3,
  shoulder: (s: number): V3 => [s * 0.215, 1.462, 0.005],
  elbow: (s: number): V3 => [s * 0.365, 1.215, -0.005],
  wrist: (s: number): V3 => [s * 0.455, 1.0, 0.07],
  hand: (s: number): V3 => [s * 0.478, 0.94, 0.092],
  thigh: (s: number): V3 => [s * 0.1, 0.86, 0],
  knee: (s: number): V3 => [s * 0.118, 0.5, 0.03],
  ankle: (s: number): V3 => [s * 0.128, 0.12, 0],
}

/** 두 마디 팔다리: 선 자세의 길이와 굽는 쪽 */
interface Limb {
  root: V3
  mid: V3
  end: V3
  upper: number
  lower: number
  /** 선 자세의 두 마디가 선 틀 (거꾸로) */
  upperRest: M3
  lowerRest: M3
  /** 선 자세에서 뻗은 쪽과 굽은 쪽 */
  along: V3
  pole: V3
}
function limb(root: V3, mid: V3, end: V3): Limb {
  const along = unit(add(end, root, -1))
  const off = add(mid, root, -1)
  const pole = unit(add(off, along, -dot(off, along)))
  return {
    root, mid, end, along, pole,
    upper: Math.hypot(...off),
    lower: Math.hypot(...add(end, mid, -1)),
    upperRest: flip(frame(off, pole)),
    lowerRest: flip(frame(add(end, mid, -1), pole)),
  }
}
const sides = <T>(f: (s: number) => T): [T, T] => [f(1), f(-1)]
const ARM = sides((s) => limb(JOINT.shoulder(s), JOINT.elbow(s), JOINT.hand(s)))
const LEG = sides((s) => limb(JOINT.thigh(s), JOINT.knee(s), JOINT.ankle(s)))
/** 선 자세의 손: 손끝이 가는 쪽과 손등이 보는 쪽으로 세운 틀 (손바닥은 몸을 본다) */
const PALM = sides((s) => frame(add(JOINT.hand(s), JOINT.elbow(s), -1), [s, 0, -0.1]))
export const LEG_LENGTH = LEG[0].upper + LEG[0].lower

/** 가장 짧게 돌려 a 를 b 에 맞출 때 v 가 가는 쪽 */
function swing(a: V3, b: V3, v: V3): V3 {
  const axis = cross(a, b)
  const c = dot(a, b)
  if (c < -0.999) return v
  return add(add([v[0] * c, v[1] * c, v[2] * c], cross(axis, v)), axis, dot(axis, v) / (1 + c))
}

/** from 에 매인 팔다리를 pole 쪽으로 굽혀 끝을 to 에 댄다. 못 닿으면 거의 편 채로 가장 가까이 간다 */
function reach(l: Limb, from: V3, to: V3, pole: V3, twist = 0): [Rigid, Rigid] {
  const gap = add(to, from, -1)
  const far = clamp(Math.hypot(...gap), Math.abs(l.upper - l.lower) + 0.02, (l.upper + l.lower) * 0.9985)
  const dir = unit(gap)
  const along = (l.upper * l.upper - l.lower * l.lower + far * far) / (2 * far)
  const side = unit(add(pole, dir, -dot(pole, dir)))
  const mid = add(add(from, dir, along), side, Math.sqrt(Math.max(0, l.upper * l.upper - along * along)))
  const end = add(from, dir, far)
  const lower = add(end, mid, -1)
  let low = frame(lower, side)
  if (twist) {
    // 아래 마디를 제 축으로 튼다 (손바닥이 보는 쪽)
    const [c, s] = [Math.cos(twist), Math.sin(twist)]
    low = times(low, [1, 0, 0, 0, c, -s, 0, s, c])
  }
  return [hinge(times(frame(add(mid, from, -1), side), l.upperRest), l.root, from), hinge(times(low, l.lowerRest), l.mid, mid)]
}

// ===== 발 =====
/**
 * 신 바닥은 둥글다. 발을 r 만큼 굴리면(+ 뒤꿈치가 들리고, - 앞코가 들린다) 발목이 얼마나 높고 얼마나 앞에 있나.
 * 땅에 닿은 점이 미끄러지지 않게 굴러간 거리를 쌓아 둔다.
 */
const ROLL = (() => {
  /** 신을 이루는 두 타원: 발목에서 잰 가운데 (높이, 앞)와 반지름 */
  const SHOE = [[-0.042, 0.082, 0.074, 0.14], [-0.005, -0.012, 0.095, 0.086]] as const
  const high = (r: number) => Math.max(...SHOE.map(([y, z, ry, rz]) => Math.hypot(ry * Math.cos(r), rz * Math.sin(r)) - (y * Math.cos(r) - z * Math.sin(r))))
  const step = 0.02
  const [from, to] = [-0.8, 1.6]
  const n = Math.round((to - from) / step)
  const zero = Math.round(-from / step)
  const y = Array.from({ length: n + 1 }, (_, i) => high(from + i * step))
  const z = new Array<number>(n + 1).fill(0)
  for (let i = zero + 1; i <= n; i++) z[i] = z[i - 1]! + ((y[i]! + y[i - 1]!) / 2) * step
  for (let i = zero - 1; i >= 0; i--) z[i] = z[i + 1]! - ((y[i]! + y[i + 1]!) / 2) * step
  return (r: number) => {
    const q = clamp((r - from) / step, 0, n - 1e-6)
    const i = Math.floor(q)
    return { y: lerp(y[i]!, y[i + 1]!, q - i), z: lerp(z[i]!, z[i + 1]!, q - i) }
  }
})()

/** 발 하나의 자리: 평평하게 디뎠을 때 발목이 설 곳과 높이(x, y, z), 그 높이에서 땅을 떠난 몫, 방향, 구른 각 */
export interface FootPose {
  x: number
  y: number
  z: number
  rise: number
  yaw: number
  roll: number
}
interface Foot extends FootPose {
  side: 1 | -1
  down: boolean
  /** 뜬 발: 떠난 자리에서 디딜 자리까지 얼마나 왔나 (0~1) */
  way: number
  from: Omit<FootPose, 'rise'>
  /** 뜬 발이 오르는 높이 */
  high: number
  /** 디딘 발: 디딘 뒤로 몸이 지나간 정도 (0~1) */
  stance: number
}

/** 걸음의 숫자. 빠르기는 1초에 모델 길이. 두 값은 걸을 때와 달릴 때 */
export const PACE = {
  /** 1초에 딛는 걸음 수: 느릴 때와, 빨라질수록 더해지는 몫 */
  beat: 1.15,
  beatMore: 4.2,
  beatSoft: 4.2,
  /** 한 발로 버티는 동안 몸이 지나가는 거리의 한도 */
  reach: 1.04,
  /** 디딜 자리를 몸보다 앞에 두는 몫 (나머지는 뒤에서 앞꿈치로 민다) */
  front: 0.36,
  /** 발을 가운데에서 옆으로 벌려 딛는 폭 */
  wide: [0.13, 0.195] as [number, number],
  /** 허리가 내려앉는 깊이와, 디딜 때마다 눌렸다 솟는 폭 */
  drop: [0.045, 0.14] as [number, number],
  bob: [-0.02, 0.055] as [number, number],
  /** 발을 드는 높이 */
  lift: [0.09, 0.115] as [number, number],
}
const RUN = [2.0, 3.4] as const
/** 아무리 서둘러도 발을 떼어 딛는 데 걸리는 시간 (초) */
const HASTE = 0.13
/** 내려앉는 발이 그때의 몸에서 떨어져 있을 수 있는 거리 */
const LAND = 0.75
/** 디딘 발이 엉덩이 마디에서 이만큼 떨어지기 전에 떼려고 걸음을 재촉하고, 이만큼 뒤나 앞으로 멀어지면 바로 뗀다 */
const TRAIL = { near: 0.54, back: 0.6, front: 0.5 }
/** 엎어졌을 때 허리에서 발까지: 이보다 멀면 발이 끌려간다 */
const STRETCH = 0.75
/** 두 발로 버틸 때: 발을 옮기는 시간, 발 사이의 폭, 발이 닿은 뒤 몸이 더 갈 거리(시간과 한도), 그 자리의 몸에서 앞발과 뒷발까지, 몸이 이보다 멀어지면 뗀다, 서 있을 때 버티는 시간 */
const DIG = { hop: 0.075, wide: 0.09, more: 0.065, most: 0.26, front: 0.4, back: -0.2, far: 0.6, keep: 0.38 }
const NOWHERE = { x: 0, z: 0 }

/** 땅에 붙은 발과 앞으로 나가는 발. 디딘 발은 세계에 못 박히고, 뜬 발은 몸이 갈 자리로 날아간다 */
export class Gait {
  /** 한 바퀴(두 걸음)의 어디인가. 왼발이 0에, 오른발이 0.5에 딛는다 */
  phase = 0
  going = false
  cycle = 1
  duty = 0.6
  /** 0 걷기 ~ 1 달리기 */
  run = 0
  /** 단계가 건너뛴 몫. 몸의 출렁임이 튀지 않게 천천히 없앤다 */
  skip = 0
  readonly feet: [Foot, Foot]
  /** 서 있을 때 앞에 두는 발 (왼발 1, 오른발 -1) */
  private lead = 1
  /** 몸이 보는 쪽으로 나아가는 정도: 1 앞으로 ~ 0 옆으로 ~ -1 뒷걸음 */
  fore = 1
  /** 두 발로 버틴 지 얼마나 됐나 (버티지 않으면 -1) */
  private dug = -1

  constructor(private readonly ground: (x: number, z: number) => number) {
    this.feet = sides((side) => ({ side: side as 1 | -1, down: true, x: 0, y: 0, z: 0, rise: 0, yaw: 0, roll: 0, way: 1, from: { x: 0, y: 0, z: 0, yaw: 0, roll: 0 }, high: 0, stance: 0.5 }))
  }

  /** 두 발을 제자리에 놓는다 (처음과, 성소로 옮겨졌을 때) */
  place(x: number, z: number, yaw: number) {
    this.going = false
    this.dug = -1
    for (const f of this.feet) {
      Object.assign(f, this.home(f, x, z, yaw), { down: true, way: 1, stance: 0.5, high: 0, rise: 0 })
      f.y = this.ground(f.x, f.z)
    }
  }
  /** 가만히 설 때 발의 자리: 어깨너비로 벌리고 한 발이 조금 앞에 선다 */
  private home(f: Foot, x: number, z: number, yaw: number, ahead = f.side * this.lead * 0.1) {
    return this.beside(f, x, z, yaw, 0.13, ahead, 0.22)
  }
  private beside(f: Foot, x: number, z: number, yaw: number, wide: number, ahead: number, out: number) {
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)]
    return { x: x + c * f.side * wide + s * ahead, z: z - s * f.side * wide + c * ahead, yaw: yaw + f.side * out, roll: 0 }
  }
  /** 이 발이 제 바퀴의 어디인가 */
  private own(f: Foot) {
    return (this.phase + (f.side > 0 ? 0 : 0.5)) % 1
  }

  /**
   * 한 걸음 나아간다.
   * at 몸의 자리, v 몸의 빠르기(1초에), yaw 몸이 볼 방향, aside 발을 몸의 자리에서 이만큼 옮겨 딛는다(몸이 누울 때)
   */
  step(at: Flat, v: Flat, yaw: number, dt: number, aside: Flat = NOWHERE) {
    const speed = Math.hypot(v.x, v.z)
    this.skip *= Math.exp(-dt * 10)
    if (this.dug >= 0 && this.stand(at, dt)) return
    const going = speed > 0.15
    if (going) this.fore += ((v.x * Math.sin(yaw) + v.z * Math.cos(yaw)) / speed - this.fore) * (1 - Math.exp(-dt * 20))
    this.run += (smoothstep(RUN[0], RUN[1], speed) - this.run) * (1 - Math.exp(-dt * 10))
    if (going) this.walk(at, v, speed, yaw, dt, aside)
    else {
      // 멈추는 참에 나가던 발이 앞에서 버틴다
      if (this.going) this.lead = (this.feet.find((f) => !f.down) ?? this.front(yaw)).side
      this.settle(at, yaw, dt)
    }
    this.going = going
    for (const f of this.feet) if (!f.down) this.fly(f)
  }

  private walk(at: Flat, v: Flat, speed: number, yaw: number, dt: number, aside: Flat) {
    const beat = PACE.beat + PACE.beatMore * (1 - Math.exp(-speed / PACE.beatSoft))
    this.cycle = 2 / beat
    this.duty = Math.min(lerp(0.66, 0.55, smoothstep(0.6, 2.6, speed)), PACE.reach / (speed * this.cycle))
    const { duty, cycle, feet } = this
    /** 엉덩이 마디에서 잰 발의 자리: 갈 쪽으로 앞선 거리와 옆으로 벗어난 거리 */
    const off = (f: Foot) => {
      const [dx, dz] = [f.x - at.x - Math.cos(yaw) * f.side * 0.1, f.z - at.z + Math.sin(yaw) * f.side * 0.1]
      return [(dx * v.x + dz * v.z) / speed, (dx * v.z - dz * v.x) / speed] as const
    }
    /** 이 발을 디딘 채로 몸이 더 갈 수 있는 거리: 옆으로 벗어난 발은 그만큼 일찍 다한다 */
    const spare = (f: Foot) => {
      const [ahead, across] = off(f)
      return ahead + Math.sqrt(Math.max(0, TRAIL.near ** 2 - across * across))
    }
    // 홱 꺾어서 디딘 발이 떼기도 전에 다리가 닿는 데를 벗어나겠으면, 걸음을 그만큼 재촉한다
    let haste = 1
    if (!this.going) {
      // 선 자리에서 떼는 첫걸음: 두 발이 나란한 때(한 발은 한가운데 딛고, 한 발은 지나가는 참)에서 이어 간다
      const first = feet.find((f) => !f.down) ?? (off(feet[0])[0] <= off(feet[1])[0] ? feet[0] : feet[1])
      this.raise(first, lerp(...PACE.lift, this.run))
      this.jump(first, duty + (1 - duty) * 0.42)
    } else {
      for (const f of feet) if (f.down && this.own(f) < duty) haste = Math.max(haste, Math.min(3, ((duty - this.own(f)) * cycle * speed) / Math.max(0.01, spare(f))))
      this.phase = (this.phase + (dt / cycle) * haste) % 1
    }

    // 몸에서 너무 멀어진 발은 일찍 뗀다. 갈 쪽과 어긋나게 선 발은 다른 발이 딛는 대로 뗀다
    for (const f of feet) {
      if (!f.down || this.own(f) >= duty) continue
      const [ahead, across] = off(f)
      const astray = feet.every((o) => o.down) && Math.abs(angleTo(f.yaw, yaw + f.side * 0.12)) > 1
      if (Math.hypot(ahead, across) > (ahead < 0 ? TRAIL.back : TRAIL.front) || astray) this.jump(f, duty)
    }
    for (const f of feet) {
      const p = this.own(f)
      // 박자가 건너뛰어도 발은 건너뛰지 않는다: 떼기에 늦은 발은 디딘 채로 다음 바퀴를 기다리고, 딛기에 늦은 발은 서둘러 마저 나간다
      if (f.down ? p < duty || p > lerp(duty, 1, 0.6) : p < duty && f.way > 0.97) {
        if (!f.down) this.plant(f)
        f.stance = p < duty ? p / duty : 0
        const [land, push] = [1 - smoothstep(0, 0.22, f.stance), smoothstep(0.45, 1, f.stance)]
        // 뒷걸음은 앞꿈치로 딛고 뒤꿈치로 뗀다
        f.roll = this.fore > 0 ? this.fore * (lerp(0.62, 0.9, this.run) * push - this.strike * land) : -this.fore * (0.45 * land - 0.3 * push)
      } else {
        if (f.down) this.raise(f, lerp(...PACE.lift, this.run))
        const left = Math.max(p < duty ? 0 : (cycle * (1 - p)) / haste, (1 - f.way) * HASTE)
        f.way = Math.min(1, f.way + ((1 - f.way) * dt) / Math.max(dt, left))
        const front = duty * cycle * PACE.front
        /** 이 발이 땅에 닿을 때 몸이 있을 자리 */
        const body = { x: at.x + aside.x + v.x * left, z: at.z + aside.z + v.z * left }
        const to = this.beside(f, body.x + v.x * front, body.z + v.z * front, yaw, lerp(...PACE.wide, this.run), 0, 0.12)
        // 걷는 쪽이 꺾이면 디딜 자리는 미끄러지듯 옮겨 가고, 다 와서 내려앉는 발은 가던 데에 딛는다: 어느 참에 꺾어도 발이 건너뛰지 않는다. 다리가 닿지 않을 데면 닿는 데까지 당긴다
        const spot = this.aim(f, to, 1 - Math.max(0.6, smoothstep(0.7, 0.95, f.way)) ** (dt * 60))
        const far = Math.hypot(spot.x - body.x, spot.z - body.z)
        if (far > LAND) this.aim(f, { ...spot, x: lerp(body.x, spot.x, LAND / far), z: lerp(body.z, spot.z, LAND / far) })
      }
    }
  }
  private get strike() {
    return lerp(0.3, 0.2, this.run)
  }

  /**
   * 두 발로 버틴다: 두 발을 한꺼번에 몸이 갈 자리의 앞뒤로 벌려 딛고, 몸이 거기서 멀어질 때까지 떼지 않는다. 이미 그쯤에 디딘 발은 그대로 둔다.
   * foe 당기는 것이 있는 쪽, lead 그쪽에 두는 발(왼발 1, 오른발 -1), yaw 몸이 보는 쪽
   */
  dig(at: Flat, v: Flat, foe: number, lead: number, yaw: number) {
    this.dug = 0
    this.lead = lead
    const ahead = DIG.hop + Math.min(DIG.more, DIG.most / (Math.hypot(v.x, v.z) || 1))
    for (const f of this.feet) {
      const far = f.side === lead ? DIG.front : DIG.back
      const to = { x: at.x + v.x * ahead + Math.sin(foe) * far + Math.cos(foe) * f.side * DIG.wide, z: at.z + v.z * ahead + Math.cos(foe) * far - Math.sin(foe) * f.side * DIG.wide, yaw: f.side === lead ? yaw + angleTo(yaw, foe) * 0.6 : yaw + f.side * 0.25 }
      this.aim(f, to)
      if (f.down && Math.hypot(f.x - to.x, f.z - to.z) < 0.16) continue
      this.raise(f, 0.06)
    }
  }
  /** 버티고 있다. 다 버텼으면 false: 멀어진 발부터 다시 걷는다 */
  private stand(at: Flat, dt: number) {
    this.dug += dt
    for (const f of this.feet) {
      if (f.down) {
        // 몸이 뒤로 갈수록 발끝이 들리고 뒤꿈치가 박힌다
        f.roll += (-0.42 * smoothstep(0.2, DIG.far, Math.hypot(f.x - at.x, f.z - at.z)) - f.roll) * (1 - Math.exp(-dt * 24))
        continue
      }
      f.way = Math.min(1, f.way + dt / DIG.hop)
      this.fly(f)
      if (f.way >= 1) this.plant(f)
    }
    const gone = this.feet.some((f) => f.down && Math.hypot(f.x - at.x, f.z - at.z) > DIG.far)
    if (!gone && this.dug < DIG.keep) return true
    this.dug = -1
    this.going = false
    return false
  }

  /** 더 앞에 있는 발 */
  private front(yaw: number) {
    const [l, r] = this.feet
    return (l.x - r.x) * Math.sin(yaw) + (l.z - r.z) * Math.cos(yaw) > 0 ? l : r
  }

  /** 서 있다: 제자리에서 벗어난 발을 하나씩 옮겨 딛는다 */
  private settle(at: Flat, yaw: number, dt: number) {
    const { feet } = this
    let busy = false
    for (const f of feet) {
      if (f.down) continue
      busy = true
      f.way += ((1 - f.way) * dt) / Math.max(dt, (1 - f.way) * 0.17)
      this.aim(f, this.home(f, at.x, at.z, yaw, f.side === this.lead ? 0.17 : undefined))
      if (f.way > 0.995) this.plant(f)
    }
    for (const f of feet) if (f.down) f.roll += (0 - f.roll) * (1 - Math.exp(-dt * 16))
    if (busy) return
    const off = feet.map((f) => {
      const h = this.home(f, at.x, at.z, yaw)
      return Math.hypot(f.x - h.x, f.z - h.z) + Math.abs(angleTo(f.yaw, h.yaw)) * 0.16
    })
    const worst = off[0]! > off[1]! ? 0 : 1
    if (off[worst]! <= 0.1) return
    this.raise(feet[worst]!, clamp(off[worst]! * 0.25, 0.03, 0.09))
    this.aim(feet[worst]!, this.home(feet[worst]!, at.x, at.z, yaw))
  }

  /** 쓰러진다: 뜬 발은 내려놓고 발끝만 땅에 남긴다. 몸이 멀어지면 끌려간다 */
  fall(at: Flat, yaw: number, tip: number, dt: number) {
    this.going = false
    this.dug = -1
    for (const f of this.feet) {
      if (!f.down) {
        f.way = Math.min(1, f.way + dt / 0.14)
        this.aim(f, this.home(f, at.x, at.z, yaw))
        this.fly(f)
        if (f.way >= 1) this.plant(f)
      }
      f.roll += (tip - f.roll) * (1 - Math.exp(-dt * 12))
      const [dx, dz] = [f.x - at.x, f.z - at.z]
      const far = Math.hypot(dx, dz)
      if (far <= STRETCH) continue
      f.x = at.x + (dx / far) * STRETCH
      f.z = at.z + (dz / far) * STRETCH
    }
  }

  /** 이 발이 바퀴의 p 에 오도록 건너뛴다 */
  private jump(f: Foot, p: number) {
    const next = (p - (f.side > 0 ? 0 : 0.5) + 1) % 1
    const gap = next - this.phase
    this.skip -= gap - Math.round(gap)
    this.phase = next
  }
  private raise(f: Foot, high: number) {
    f.down = false
    f.way = 0
    f.high = high
    f.from = { x: f.x, y: f.y, z: f.z, yaw: f.yaw, roll: f.roll }
  }
  private plant(f: Foot) {
    f.down = true
    f.way = 1
    f.stance = 0
    f.rise = 0
    f.y = this.ground(f.x, f.z)
  }
  private readonly target = new Map<Foot, Flat & { yaw: number }>()
  /** 디딜 자리를 to 로 옮긴다 (k 만큼만) */
  private aim(f: Foot, to: Flat & { yaw: number }, k = 1) {
    const was = this.target.get(f)
    const spot = was && k < 1 ? { x: lerp(was.x, to.x, k), z: lerp(was.z, to.z, k), yaw: was.yaw + angleTo(was.yaw, to.yaw) * k } : to
    this.target.set(f, spot)
    return spot
  }
  /** 뜬 발의 자리: 떠날 때도 디딜 때도 땅에 대해 멈춰 있다 */
  private fly(f: Foot) {
    const to = this.target.get(f)!
    const { from, way } = f
    // 다 나간 다음에 내려앉는다: 딛는 참에 땅을 쓸지 않는다
    const k = smoothstep(0, 0.95, way)
    f.x = lerp(from.x, to.x, k)
    f.z = lerp(from.z, to.z, k)
    // 몸이 홱 돌면 발이 먼저 그쪽을 본다
    f.yaw = from.yaw + angleTo(from.yaw, to.yaw) * smoothstep(0, 0.55, way)
    f.rise = f.high * Math.sin(Math.PI * way ** 0.6)
    // 볼록한 땅을 넘어갈 때는 발밑의 땅에서 잰다
    f.y = Math.max(lerp(from.y, this.ground(to.x, to.z), k), this.ground(f.x, f.z)) + f.rise
    const land = this.going ? smoothstep(0.55, 0.95, way) * (this.fore > 0 ? -this.fore * this.strike : -this.fore * 0.45) : 0
    f.roll = from.roll * (1 - smoothstep(0.08, 0.66, way)) + Math.max(0, this.fore) * this.run * 0.6 * Math.sin(Math.PI * clamp(way / 0.6)) + land
  }
}

// ===== 온몸 =====
/** 손 하나 */
export interface Hand {
  /** 가슴에서 잰 자리 (선 자세의 자리로 적는다) */
  at: V3
  /** 팔꿈치를 이쪽으로 당긴다 (0이면 팔이 뻗은 쪽에 맡긴다) */
  elbow: V3
  /** 손바닥이 보는 쪽을 튼 각과, 손목을 손등 쪽으로 젖힌 각 */
  twist: number
  bend: number
  /** 땅이나 다른 데를 짚는 자리(몸이 선 자리에서 잰다)와 거기로 끌리는 정도 */
  touch: V3
  hold: number
}
/** 온몸의 자세 하나. 각은 저마다 어버이에 대해 돌린 것이다 */
export interface Pose {
  /** 허리를 선 자리에서 옮긴 만큼 */
  shift: V3
  hip: V3
  chest: V3
  head: V3
  hands: [Hand, Hand]
  /** 무릎이 벌어진 정도: 0 앞으로 굽는다 ~ 1 옆으로 눕는다 */
  knees: number
  /** 등에 진 것을 제자리에서 옮긴 만큼과 돌린 각, 그 위에 앉은 둘의 각 */
  packShift: V3
  pack: V3
  extra: [V3, V3]
}
const toward = <T extends number[]>(a: T, b: T, k: number) => a.map((v, i) => lerp(v, b[i]!, k)) as T
export const mixHand = (a: Hand, b: Hand, k: number): Hand => ({ at: toward(a.at, b.at, k), elbow: toward(a.elbow, b.elbow, k), twist: lerp(a.twist, b.twist, k), bend: lerp(a.bend, b.bend, k), touch: b.hold > a.hold ? b.touch : a.touch, hold: lerp(a.hold, b.hold, k) })
/** a 에서 b 로 k 만큼 간 자세 */
export function mixPose(a: Pose, b: Pose, k: number): Pose {
  return {
    shift: toward(a.shift, b.shift, k), hip: toward(a.hip, b.hip, k), chest: toward(a.chest, b.chest, k), head: toward(a.head, b.head, k),
    hands: [mixHand(a.hands[0], b.hands[0], k), mixHand(a.hands[1], b.hands[1], k)], knees: lerp(a.knees, b.knees, k),
    packShift: toward(a.packShift, b.packShift, k), pack: toward(a.pack, b.pack, k), extra: [toward(a.extra[0], b.extra[0], k), toward(a.extra[1], b.extra[1], k)],
  }
}

export interface Root {
  x: number
  y: number
  z: number
  yaw: number
}
/** 무릎이 올라올 수 있는 높이(허리의 틀에서 잰다)와, 그래도 뜬 발이 땅에서 떠 있는 높이 */
const KNEE = { top: 0.75, clear: 0.035 }
/** 어버이(up)에 매인 뼈: at 을 가운데로 turn 만큼 돌고 shift 만큼 옮긴다 */
export const child = (up: Rigid, at: V3, turn: V3, shift: V3 = [0, 0, 0]) => hinge(times(up.m, euler(turn)), at, apply(up, add(at, shift)))
/** 자세와 두 발로 뼈마다의 행렬을 낸다. 발은 세계에, 나머지는 몸이 선 자리(root)에 매인다. 자락은 우선 허리를, 짐의 부품은 짐을 따른다 */
export function solve(pose: Pose, feet: readonly [FootPose, FootPose], root: Root, packAt: V3, riders: readonly V3[]): Rigid[] {
  const out: Rigid[] = []
  const hip = hinge(euler(pose.hip), JOINT.hip, add(JOINT.hip, pose.shift))
  const chest = child(hip, JOINT.chest, pose.chest)
  out[B.hip] = hip
  out[B.chest] = chest
  out[B.head] = child(chest, JOINT.head, pose.head)
  pose.hands.forEach((h, i) => {
    const l = ARM[i]!
    const to = blend(apply(chest, h.at), h.touch, h.hold)
    to[1] = Math.max(to[1], 0.05)
    // 위팔이 제 축으로 비틀리면 소매가 꼬인다: 팔꿈치는 팔을 뻗은 쪽에 따라 저절로 가는 데서 조금만 당긴다
    const from = apply(chest, l.root)
    const aim = unit(add(to, from, -1))
    const elbow = add(swing(spin(chest.m, l.along), aim, spin(chest.m, l.pole)), spin(chest.m, h.elbow))
    let [upper, fore] = reach(l, from, to, elbow, h.twist)
    // 엎드리면 팔꿈치가 땅에 묻힌다: 묻힌 만큼 들어 올린다
    const under = 0.08 - apply(upper, l.mid)[1]
    if (under > 0) [upper, fore] = reach(l, from, to, add(elbow, [0, 1, 0], under * 14), h.twist)
    out[i ? B.armR : B.armL] = upper
    out[i ? B.foreR : B.foreL] = fore
    const wrist = JOINT.wrist(i ? -1 : 1)
    out[i ? B.handR : B.handL] = h.bend ? hinge(times(fore.m, times(times(PALM[i]!, euler([0, 0, h.bend])), flip(PALM[i]!))), wrist, apply(fore, wrist)) : fore
  })
  const [c, s] = [Math.cos(root.yaw), Math.sin(root.yaw)]
  const level = flip(hip.m)
  feet.forEach((f, i) => {
    const l = LEG[i]!
    const out1 = i ? -1 : 1
    const turn = angleTo(root.yaw, f.yaw)
    const [dx, dz] = [f.x - root.x, f.z - root.z]
    // 무릎은 몸과 발의 가운데 방향으로 굽는다. 주저앉거나 누우면 옆으로 벌어진다
    const aside = clamp(turn * 0.6, -0.5, 0.5)
    const knee = blend([Math.sin(aside) + out1 * 0.12, 0, Math.cos(aside)], [out1, -0.35, 0.2], pose.knees)
    // 뜬 발을 낮춘 정도(0~1)만큼 높이도 구른 각도 줄어든다
    const [room, ease] = [Math.max(0, f.rise - KNEE.clear), smoothstep(KNEE.clear, KNEE.clear * 2.5, f.rise)]
    const put = (low: number) => {
      const roll = f.roll * (1 - low * ease)
      const sole = ROLL(roll)
      const ankle: V3 = [c * dx - s * dz + Math.sin(turn) * sole.z, f.y - root.y - room * low + sole.y, s * dx + c * dz + Math.cos(turn) * sole.z]
      return [...reach(l, apply(hip, l.root), ankle, knee), roll] as const
    }
    const high = (thigh: Rigid) => spin(level, add(apply(thigh, l.mid), hip.t, -1))[1] > KNEE.top
    let [upper, shin, roll] = put(0)
    // 무릎이 배까지 올라오면 뜬 발을 낮춘다. 땅을 쓸지는 않는다
    if (room > 0 && high(upper)) {
      let [from, to] = [0, 1]
      for (let n = 0; n < 5; n++) {
        const low = (from + to) / 2
        if (high(put(low)[0])) from = low
        else to = low
      }
      ;[upper, shin, roll] = put(to)
    }
    out[i ? B.legR : B.legL] = upper
    out[i ? B.shinR : B.shinL] = shin
    // 다리가 못 닿으면 발이 다리를 따라간다: 발목이 떨어지지 않는다
    out[i ? B.footR : B.footL] = hinge(euler([roll, turn, 0]), l.end, apply(shin, l.end))
  })
  const pack = child(chest, packAt, pose.pack, pose.packShift)
  out[B.pack] = pack
  EXTRAS.forEach((bone, i) => (out[bone] = riders[i] && pose.extra[i] ? child(pack, riders[i], pose.extra[i]) : pack))
  return out
}

// ===== 옷자락 =====
/** 자락은 넷으로 나뉘어 허리띠에 매달린다: [왼쪽 1 · 오른쪽 -1, 앞 1 · 뒤 -1] */
export const HEMS = [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const
/** 자락의 길이, 허리띠에서 반지름, 가만히 늘어졌을 때 벌어진 각, 다리와 사이를 두는 틈 */
const DRAPE = { long: 0.36, wide: 0.185, slope: 0.375, gap: 0.035 }
const HANG = HEMS.map(([s, f]): V3 => [s * 0.12, 0.955, f * 0.17])
/** 자락에 닿는 다리의 자리: [뼈, 그 자리, 굵기] */
const TOUCH = LEG.flatMap((l, i) => {
  const [thigh, shin] = i ? [B.legR, B.shinR] : [B.legL, B.shinL]
  return [[thigh, blend(l.root, l.mid, 0.55), 0.072], [thigh, l.mid, 0.088], [shin, blend(l.mid, l.end, 0.35), 0.125], [shin, blend(l.mid, l.end, 0.8), 0.125]] as const
})
/** 자락 하나가 바깥으로 들린 각 */
export interface Lift {
  /** 앞자락은 앞으로, 뒷자락은 뒤로 */
  out: number
  side: number
}
/** 다리에 닿은 자락을 그 다리가 나온 쪽으로 밀어낸다 */
export function brush(bones: readonly Rigid[], hems: readonly Lift[]): Lift[] {
  const hip = bones[B.hip]!
  const back = flip(hip.m)
  const next = hems.map((h) => ({ ...h }))
  for (const [bone, at, r] of TOUCH) {
    const [x, y, z] = spin(back, add(apply(bones[bone]!, at), hip.t, -1))
    const far = Math.hypot(x, z) || 1
    const [long, away] = [Math.hypot(far - DRAPE.wide, HANG[0]![1] - y), r + DRAPE.gap]
    if (long >= DRAPE.long + away) continue
    // 허리띠에서 늘어진 선이 다리의 겉에 스치려면 이만큼 벌어져야 한다. 자락 끝보다 먼 다리에는 자락 끝만 걸린다
    const clear = long * long < DRAPE.long ** 2 + away * away ? Math.asin(Math.min(0.95, away / long)) : Math.acos(clamp((DRAPE.long ** 2 + long * long - away * away) / (2 * DRAPE.long * long)))
    const need = Math.atan2(far - DRAPE.wide, HANG[0]![1] - y) + clear - DRAPE.slope
    HEMS.forEach(([s, f], i) => {
      const h = next[i]!
      const [ahead, aside] = [Math.max(0, (z * f) / far), Math.max(0, (x * s) / far)]
      const short = need - h.out * ahead - h.side * aside
      // 옆으로 벌어진 다리는 앞뒤 자락을 함께 민다
      const share = smoothstep(0.42, 0.16, Math.abs(x - HANG[i]![0])) * Math.max(smoothstep(-0.12, 0.06, z * f), smoothstep(0.6, 0.9, aside))
      if (short <= 0 || share <= 0) return
      const k = (short * share) / Math.max(0.2, ahead * ahead + aside * aside)
      h.out = Math.min(1.8, h.out + k * ahead)
      h.side = Math.min(0.9, h.side + k * aside)
    })
  }
  return next
}
export function drape(bones: Rigid[], i: number, { out, side }: Lift) {
  const hip = bones[B.hip]!
  const [s, f] = HEMS[i]!
  bones[B.hem1 + i] = hinge(times(hip.m, times(euler([-f * out, 0, 0]), euler([0, 0, s * side]))), HANG[i]!, apply(hip, HANG[i]!))
}

/** 셰이더에 보낼 꼴: 뼈마다 4×4 (세로줄부터) */
export function pack16(bones: readonly Rigid[], to: Float32Array) {
  bones.forEach(({ m, t }, i) => to.set([m[0], m[3], m[6], 0, m[1], m[4], m[7], 0, m[2], m[5], m[8], 0, t[0], t[1], t[2], 1], i * 16))
  return to
}
