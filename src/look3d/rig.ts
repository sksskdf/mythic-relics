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
const TURN = Math.PI * 2
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}
const blend = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
const spin = (m: M3, v: V3): V3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]
const times = (a: M3, b: M3): M3 => {
  const c = (i: 0 | 1 | 2) => spin(a, [b[i], b[(i + 3) as 3 | 4 | 5], b[(i + 6) as 6 | 7 | 8]])
  const [x, y, z] = [c(0), c(1), c(2)]
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]
}
const flip = (m: M3): M3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]
/** x → y → z 차례로 돌린다. x 가 음수면 팔다리가 앞으로 간다 */
const euler = ([a, b, c]: V3): M3 => {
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
    this.v += (w * w * (to - this.x) - 2 * this.damp * w * this.v) * dt
    this.x += this.v * dt
    return this.x
  }
  rest(x = 0) {
    this.x = x
    this.v = 0
  }
}

// ===== 뼈 =====
/** 뼈의 번호. 모델은 점마다 이 번호 넷과 몫을 갖고 온다. extra 둘은 등에 진 것이 제 부품을 따로 흔들 때 쓴다 */
export const B = { hip: 0, chest: 1, head: 2, armL: 3, foreL: 4, armR: 5, foreR: 6, legL: 7, shinL: 8, footL: 9, legR: 10, shinR: 11, footR: 12, pack: 13, extra1: 14, extra2: 15, hemL: 16, hemR: 17 } as const
export const BONE_COUNT = 18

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

/** 발 하나의 자리: 평평하게 디뎠을 때 발목이 설 곳(x, z), 땅에서 뜬 높이, 방향, 구른 각 */
export interface FootPose {
  x: number
  y: number
  z: number
  yaw: number
  roll: number
}
interface Foot extends FootPose {
  side: 1 | -1
  down: boolean
  /** 뜬 발: 떠난 자리에서 디딜 자리까지 얼마나 왔나 (0~1) */
  way: number
  from: FootPose
  /** 뜬 발이 오르는 높이 */
  high: number
  /** 디딘 발: 디딘 뒤로 몸이 지나간 정도 (0~1) */
  stance: number
}

/** 걸음의 숫자. 빠르기는 1초에 모델 길이 */
export const PACE = {
  /** 1초에 딛는 걸음 수: 느릴 때와, 빨라질수록 더해지는 몫 */
  beat: 1.15,
  beatMore: 4.2,
  beatSoft: 4.2,
  /** 한 발로 버티는 동안 몸이 지나가는 거리의 한도 */
  reach: 0.86,
  /** 디딜 자리를 몸보다 앞에 두는 몫 (나머지는 뒤에서 앞꿈치로 민다) */
  front: 0.4,
  /** 달릴 때 허리가 내려앉는 깊이 */
  drop: 0.1,
  /** 발을 드는 높이: 걸을 때, 달릴 때 */
  lift: [0.07, 0.17] as [number, number],
  bob: 0.03,
}
const RUN = [2.0, 3.4] as const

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

  constructor(private readonly ground: (x: number, z: number) => number) {
    this.feet = sides((side) => ({ side: side as 1 | -1, down: true, x: 0, y: 0, z: 0, yaw: 0, roll: 0, way: 1, from: { x: 0, y: 0, z: 0, yaw: 0, roll: 0 }, high: 0, stance: 0.5 }))
  }

  /** 두 발을 제자리에 놓는다 (처음과, 성소로 옮겨졌을 때) */
  place(x: number, z: number, yaw: number) {
    this.going = false
    for (const f of this.feet) {
      Object.assign(f, this.home(f, x, z, yaw), { down: true, way: 1, stance: 0.5, high: 0 })
      f.y = this.ground(f.x, f.z)
    }
  }
  /** 가만히 설 때 발의 자리: 어깨너비로 벌리고 왼발이 조금 앞에 선다 */
  private home(f: Foot, x: number, z: number, yaw: number) {
    return this.beside(f, x, z, yaw, 0.115, f.side * 0.05 - 0.02, 0.2)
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
   * at 몸의 자리, v 몸의 빠르기(1초에), yaw 몸이 갈 방향
   */
  step(at: { x: number; z: number }, v: { x: number; z: number }, yaw: number, dt: number) {
    const speed = Math.hypot(v.x, v.z)
    const going = speed > 0.15
    this.run += (smoothstep(RUN[0], RUN[1], speed) - this.run) * (1 - Math.exp(-dt * 10))
    this.skip *= Math.exp(-dt * 10)
    if (going) this.walk(at, v, speed, yaw, dt)
    else this.settle(at, yaw, dt)
    this.going = going
    for (const f of this.feet) if (!f.down) this.fly(f)
  }

  private walk(at: { x: number; z: number }, v: { x: number; z: number }, speed: number, yaw: number, dt: number) {
    const beat = PACE.beat + PACE.beatMore * (1 - Math.exp(-speed / PACE.beatSoft))
    this.cycle = 2 / beat
    this.duty = Math.min(lerp(0.66, 0.55, smoothstep(0.6, 2.6, speed)), PACE.reach / (speed * this.cycle))
    const { duty, cycle, feet } = this
    if (!this.going) {
      // 선 자리에서 떼는 첫걸음: 두 발이 나란한 때(한 발은 한가운데 딛고, 한 발은 지나가는 참)에서 이어 간다
      const back = (f: Foot) => (f.x - at.x) * v.x + (f.z - at.z) * v.z
      const first = feet.find((f) => !f.down) ?? (back(feet[0]) <= back(feet[1]) ? feet[0] : feet[1])
      this.jump(first, duty + (1 - duty) * 0.42)
    } else this.phase = (this.phase + dt / cycle) % 1

    // 몸에서 너무 멀어진 발은 일찍 뗀다
    for (const f of feet) {
      if (!f.down || this.own(f) >= duty) continue
      const far = Math.hypot(f.x - at.x, f.z - at.z)
      const behind = (f.x - at.x) * v.x + (f.z - at.z) * v.z < 0
      if (far > (behind ? 0.62 : 0.5) || Math.abs(angleTo(f.yaw, yaw + f.side * 0.12)) > 1) this.jump(f, duty)
    }
    for (const f of feet) {
      const p = this.own(f)
      if (p < duty) {
        if (!f.down) this.plant(f)
        f.stance = p / duty
        const push = smoothstep(0.45, 1, f.stance)
        f.roll = -this.strike * (1 - smoothstep(0, 0.22, f.stance)) + lerp(0.62, 0.9, this.run) * push
      } else {
        if (f.down) this.raise(f, lerp(PACE.lift[0], PACE.lift[1], this.run))
        const left = cycle * (1 - p)
        f.way = Math.min(1, f.way + ((1 - f.way) * dt) / Math.max(dt, left))
        const ahead = left + duty * cycle * PACE.front
        const to = this.beside(f, at.x + v.x * ahead, at.z + v.z * ahead, yaw, lerp(0.095, 0.075, this.run), 0, 0.12)
        this.aim(f, to)
      }
    }
  }
  private get strike() {
    return lerp(0.3, 0.2, this.run)
  }

  /** 서 있다: 제자리에서 벗어난 발을 하나씩 옮겨 딛는다 */
  private settle(at: { x: number; z: number }, yaw: number, dt: number) {
    const { feet } = this
    let busy = false
    for (const f of feet) {
      if (f.down) continue
      busy = true
      f.way += ((1 - f.way) * dt) / Math.max(dt, (1 - f.way) * 0.2)
      this.aim(f, this.home(f, at.x, at.z, yaw))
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
  fall(at: { x: number; z: number }, yaw: number, tip: number, dt: number) {
    this.going = false
    for (const f of this.feet) {
      if (!f.down) {
        f.way = Math.min(1, f.way + dt / 0.14)
        this.aim(f, this.home(f, at.x, at.z, yaw))
        this.fly(f)
        if (f.way >= 1) this.plant(f)
      }
      f.roll += (tip - f.roll) * (1 - Math.exp(-dt * 12))
      const [dx, dz] = [f.x - at.x, f.z - at.z]
      const over = Math.hypot(dx, dz) - 0.68
      if (over <= 0) continue
      f.x -= (dx / (over + 0.68)) * over
      f.z -= (dz / (over + 0.68)) * over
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
    f.y = this.ground(f.x, f.z)
  }
  private readonly target = new Map<Foot, { x: number; z: number; yaw: number }>()
  private aim(f: Foot, to: { x: number; z: number; yaw: number }) {
    this.target.set(f, to)
  }
  /** 뜬 발의 자리: 떠날 때도 디딜 때도 땅에 대해 멈춰 있다 */
  private fly(f: Foot) {
    const to = this.target.get(f)!
    const { from, way } = f
    const k = way * way * (3 - 2 * way)
    f.x = lerp(from.x, to.x, k)
    f.z = lerp(from.z, to.z, k)
    f.yaw = from.yaw + angleTo(from.yaw, to.yaw) * k
    f.y = lerp(from.y, this.ground(to.x, to.z), k) + f.high * Math.sin(Math.PI * way ** 0.8)
    f.roll = from.roll * (1 - smoothstep(0.08, 0.66, way)) + this.run * 0.35 * Math.sin(Math.PI * clamp(way / 0.6)) - this.strike * smoothstep(0.55, 0.95, way) * (this.going ? 1 : 0)
  }
}

// ===== 온몸 =====
/** 손 하나 */
export interface Hand {
  /** 가슴에서 잰 자리 (선 자세의 자리로 적는다) */
  at: V3
  /** 팔꿈치를 이쪽으로 당긴다 (0이면 팔이 뻗은 쪽에 맡긴다) */
  elbow: V3
  /** 손바닥이 보는 쪽을 튼 각 */
  twist: number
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
/** a 에서 b 로 k 만큼 간 자세 */
export function mixPose(a: Pose, b: Pose, k: number): Pose {
  const hand = (p: Hand, q: Hand): Hand => ({ at: toward(p.at, q.at, k), elbow: toward(p.elbow, q.elbow, k), twist: lerp(p.twist, q.twist, k), touch: q.hold > p.hold ? q.touch : p.touch, hold: lerp(p.hold, q.hold, k) })
  return {
    shift: toward(a.shift, b.shift, k), hip: toward(a.hip, b.hip, k), chest: toward(a.chest, b.chest, k), head: toward(a.head, b.head, k),
    hands: [hand(a.hands[0], b.hands[0]), hand(a.hands[1], b.hands[1])], knees: lerp(a.knees, b.knees, k),
    packShift: toward(a.packShift, b.packShift, k), pack: toward(a.pack, b.pack, k), extra: [toward(a.extra[0], b.extra[0], k), toward(a.extra[1], b.extra[1], k)],
  }
}

export interface Root {
  x: number
  y: number
  z: number
  yaw: number
}
/** 자세와 두 발로 뼈마다의 행렬을 낸다. 발은 세계에, 나머지는 몸이 선 자리(root)에 매인다. 자락은 우선 허리를 따른다 */
export function solve(pose: Pose, feet: readonly [FootPose, FootPose], root: Root, packAt: V3, riders: readonly [V3, V3]): Rigid[] {
  const out: Rigid[] = []
  const child = (up: Rigid, at: V3, turn: V3, shift: V3 = [0, 0, 0]) => hinge(times(up.m, euler(turn)), at, apply(up, add(at, shift)))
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
  })
  const [c, s] = [Math.cos(root.yaw), Math.sin(root.yaw)]
  feet.forEach((f, i) => {
    const l = LEG[i]!
    const out1 = i ? -1 : 1
    const turn = angleTo(root.yaw, f.yaw)
    const sole = ROLL(f.roll)
    const [dx, dz] = [f.x - root.x, f.z - root.z]
    const ankle: V3 = [c * dx - s * dz + Math.sin(turn) * sole.z, f.y - root.y + sole.y, s * dx + c * dz + Math.cos(turn) * sole.z]
    // 무릎은 몸과 발의 가운데 방향으로 굽는다. 주저앉거나 누우면 옆으로 벌어진다
    const knee = blend([Math.sin(turn * 0.6) + out1 * 0.12, 0, Math.cos(turn * 0.6)], [out1, -0.35, 0.2], pose.knees)
    const [upper, shin] = reach(l, apply(hip, l.root), ankle, knee)
    out[i ? B.legR : B.legL] = upper
    out[i ? B.shinR : B.shinL] = shin
    // 다리가 못 닿으면 발이 다리를 따라간다: 발목이 떨어지지 않는다
    out[i ? B.footR : B.footL] = hinge(euler([f.roll, turn, 0]), l.end, apply(shin, l.end))
    out[i ? B.hemR : B.hemL] = hip
  })
  const pack = child(chest, packAt, pose.pack, pose.packShift)
  out[B.pack] = pack
  riders.forEach((at, i) => (out[B.extra1 + i] = child(pack, at, pose.extra[i]!)))
  return out
}

/** 넓적다리가 허리에서 얼마나 들렸나: [앞뒤(음수가 앞), 옆] */
export function thighAngles(bones: readonly Rigid[], left: boolean): [number, number] {
  const l = LEG[left ? 0 : 1]
  const rest = unit(add(l.mid, l.root, -1))
  const d = spin(flip(bones[B.hip]!.m), spin(bones[left ? B.legL : B.legR]!.m, rest))
  return [Math.atan2(-d[2], -d[1]) - Math.atan2(-rest[2], -rest[1]), Math.asin(clamp(d[0], -1, 1)) - Math.asin(rest[0])]
}
/** 자락의 반쪽을 허리에서 이만큼 돌려 놓는다 */
export function drape(bones: Rigid[], left: boolean, pitch: number, roll: number) {
  const hip = bones[B.hip]!
  const at = JOINT.thigh(left ? 1 : -1)
  bones[left ? B.hemL : B.hemR] = hinge(times(hip.m, euler([pitch, 0, roll])), at, apply(hip, at))
}

/** 셰이더에 보낼 꼴: 뼈마다 4×4 (세로줄부터) */
export function pack16(bones: readonly Rigid[], to: Float32Array) {
  bones.forEach(({ m, t }, i) => to.set([m[0], m[3], m[6], 0, m[1], m[4], m[7], 0, m[2], m[5], m[8], 0, t[0], t[1], t[2], 1], i * 16))
  return to
}
