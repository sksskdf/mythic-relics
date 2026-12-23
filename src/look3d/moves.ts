import { clamp, lerp, smoothstep, type V3 } from './models/clay'
import type { Pack, Sway } from './pack'
import { angleTo, drape, Gait, mixPose, PACE, solve, Spring, thighAngles, type Hand, type Pose, type Rigid, type Root } from './rig'

/**
 * 주인공의 몸짓: 규칙이 알려 준 것(자리 · 벤 쪽 · 맞음 · 쓰러짐 · 부름)을 온몸의 자세로 바꾼다.
 * 걸음 위에 베기 · 움찔 · 땅 누르기가 겹치고, 쓰러짐과 일어남은 온몸을 가져간다. 길이는 모델의 것이다.
 */

const TURN = Math.PI * 2
const deg = Math.PI / 180
/** 이만큼(모델 길이) 한 번에 옮겨지면 걸은 것이 아니다 */
const LEAP = 1.5

/** 규칙에서 읽어 넣는 것. 벤 쪽과 맞음과 부름은 그 일이 일어난 그때 한 번만 넣는다 */
export interface Seen {
  x: number
  z: number
  /** 지금 벤 쪽 */
  slash?: number
  /** 지금 맞았다: 얼마나 세게 (0~1) */
  hurt?: number
  /** 지금 땅을 눌러 벼락을 부른다 */
  call?: boolean
  /** 쓰러져 있다 */
  down?: boolean
}

// ===== 자세 =====
const hand = (at: V3, elbow: V3, twist = 0, touch: V3 = [0, 0, 0], hold = 0): Hand => ({ at, elbow, twist, touch, hold })
const pose = (p: Partial<Pose>): Pose => ({
  shift: [0, 0, 0], hip: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0], hands: [hand([0.36, 1, 0.1], [0.55, -0.1, -0.85]), hand([-0.36, 1, 0.1], [-0.55, -0.1, -0.85])],
  knees: 0, packShift: [0, 0, 0], pack: [0, 0, 0], extra: [[0, 0, 0], [0, 0, 0]], ...p,
})
/** 주저앉아 두 손으로 땅을 짚는다: 서서 벼락을 부를 때와 성소에서 일어날 때 */
const CROUCH = pose({
  shift: [0, -0.5, -0.1], hip: [0.85, 0, 0], chest: [0.5, 0, 0], head: [-0.75, 0, 0], knees: 0.55,
  hands: [hand([0.3, 1.1, 0.4], [1, 0.1, -0.4], 0, [0.2, 0.05, 0.5], 1), hand([-0.3, 1.1, 0.4], [-1, 0.1, -0.4], 0, [-0.2, 0.05, 0.52], 1)],
})
/** 쓰러지는 차례: [때, 자세]. 무릎이 풀리고 → 손을 짚고 → 책에 눌려 엎어진다 */
const FALL: readonly (readonly [number, Pose])[] = [
  [0.2, pose({ shift: [0, -0.34, 0.06], hip: [0.45, 0, 0.05], chest: [0.5, 0, 0], head: [0.2, 0, 0], knees: 0.15, hands: [hand([0.34, 1.15, 0.42], [0.8, -0.4, -0.4]), hand([-0.34, 1.15, 0.42], [-0.8, -0.4, -0.4])] })],
  [0.44, pose({ shift: [0, -0.56, 0.34], hip: [1.15, 0, 0.12], chest: [0.35, 0, 0], head: [-0.5, 0.2, 0], knees: 0.5, hands: [hand([0.36, 1.4, 0.45], [1, 0.1, -0.3], 0, [0.32, 0.06, 0.92], 1), hand([-0.36, 1.4, 0.45], [-1, 0.1, -0.3], 0, [-0.34, 0.06, 0.98], 1)], pack: [-0.15, 0, 0] })],
  [0.66, pose({ shift: [0, -0.7, 0.62], hip: [1.6, 0, 0.42], chest: [-0.06, 0, 0], head: [-0.3, 0.9, 0], knees: 0.9, hands: [hand([0.42, 1.62, 0.2], [1, 0.1, 0]), hand([-0.5, 1.72, 0.12], [-1, 0.2, 0])], pack: [0.1, 0.35, 0] })],
  [0.86, pose({ shift: [0, -0.695, 0.62], hip: [1.57, 0, 0.46], chest: [-0.02, 0, 0], head: [-0.25, 1, 0], knees: 0.9, hands: [hand([0.44, 1.6, 0.18], [1, 0.1, 0]), hand([-0.52, 1.74, 0.1], [-1, 0.2, 0])], pack: [0, 0.95, 0] })],
]
function fallen(t: number): Pose {
  const i = FALL.findIndex(([at]) => t < at)
  if (i < 0) return FALL[FALL.length - 1]![1]
  if (i === 0) return FALL[0]![1]
  const [[t0, a], [t1, b]] = [FALL[i - 1]!, FALL[i]!]
  return mixPose(a, b, smoothstep(t0, t1, t))
}
/** 이만큼 지나면 엎어져 있다 */
const DOWN_FOR = 0.86
const RISE = 0.85

export class Mover {
  readonly gait: Gait
  /** 그리는 몸의 자리: 규칙의 자리를 용수철로 따라간다 (출발할 때 뒤에 남고, 멈출 때 앞으로 쏠린다) */
  x = 0
  z = 0
  yaw = 0
  bones: Rigid[] = []

  private readonly rule = { x: 0, z: 0, vx: 0, vz: 0 }
  private readonly v = { x: 0, z: 0 }
  private readonly acc = { ahead: 0, side: 0 }
  private yawTo = 0
  private spin = 0
  private t = 0
  private started = false
  private go = 0

  private readonly lean = new Spring(1.5, 0.5, 0.12)
  private readonly bank = new Spring(1.6, 0.6)
  private readonly high = new Spring(6, 0.9)
  private lastHip = 0
  private hipV = 0
  private lastTwist = 0
  private readonly load: Record<'nod' | 'roll' | 'twist' | 'jolt', Spring>
  private readonly perch = [new Spring(3.1, 0.25), new Spring(3.7, 0.25)] as const
  private readonly hem = [0, 1].map(() => ({ pitch: new Spring(3.4, 0.42), roll: new Spring(3, 0.4) }))

  /** 베기: 벤 쪽(세계), 팔이 지금 있는 자리(-1 오른쪽 ~ 1 왼쪽), 벤 뒤로 흐른 시간 */
  private slash = { yaw: 0, to: 1, t: 9, w: 0, look: 0 }
  private readonly sweep = new Spring(4.4, 0.7, -1)
  private readonly twist = new Spring(3.6, 0.8)
  /** 움찔: 밀린 쪽으로 몸이 꺾였다 돌아온다 */
  private readonly flinch = { pitch: new Spring(2, 0.42), roll: new Spring(2, 0.42), w: 0 }
  private call = { t: 9, x: 0, z: 0 }
  private down = -1
  private rise = 9
  /** 가끔 책을 추어올린다 */
  private hitch = 3

  constructor(
    private readonly ground: (x: number, z: number) => number,
    private readonly pack: Pack,
  ) {
    this.gait = new Gait(ground)
    const spring = ([hz, damp]: Sway) => new Spring(hz, damp)
    this.load = { nod: spring(pack.nod), roll: spring(pack.roll), twist: spring(pack.twist), jolt: spring(pack.jolt) }
  }

  get root(): Root {
    return { x: this.x, y: this.ground(this.x, this.z), z: this.z, yaw: this.yaw }
  }
  /** 엎어진 정도: 0 섰다 ~ 1 엎어졌다 */
  get flat() {
    return this.down < 0 ? 0 : smoothstep(0.25, DOWN_FOR, this.down)
  }
  /** 이 방향을 보고 선다 */
  face(yaw: number) {
    this.yaw = this.yawTo = yaw
    if (this.started) this.gait.place(this.x, this.z, yaw)
  }
  private land(x: number, z: number) {
    Object.assign(this, { x, z, spin: 0 })
    Object.assign(this.v, { x: 0, z: 0 })
    Object.assign(this.rule, { x, z, vx: 0, vz: 0 })
    this.gait.place(x, z, this.yaw)
  }

  update(now: Seen, dt: number) {
    const { rule } = this
    if (!this.started || Math.hypot(now.x - rule.x, now.z - rule.z) > LEAP) {
      this.started = true
      this.land(now.x, now.z)
    }
    if (dt <= 0) return
    this.notice(now, dt)
    // 규칙의 빠르기는 한 번에 바뀐다. 밀려난 만큼은 걸은 것이 아니다
    const push = now.hurt ? { x: now.x - rule.x - rule.vx * dt, z: now.z - rule.z - rule.vz * dt } : { x: 0, z: 0 }
    if (now.hurt) this.struck(push, now.hurt)
    Object.assign(rule, { vx: (now.x - rule.x - push.x) / dt, vz: (now.z - rule.z - push.z) / dt, x: now.x, z: now.z })
    this.follow(dt)
    this.turn(dt)
    this.t += dt
    if (this.down >= 0) this.gait.fall(this.hipOver(), this.yaw, 1.25 * smoothstep(0.1, 0.55, this.down), dt)
    else this.gait.step(this, { x: rule.vx, z: rule.vz }, this.yawTo, dt)
    this.bones = solve(this.stance(dt), this.gait.feet, this.root, this.pack.at, this.pack.riders)
    this.skirt(dt)
  }

  /** 일어난 일을 적어 둔다 */
  private notice(now: Seen, dt: number) {
    const { slash, call } = this
    slash.t += dt
    call.t += dt
    this.rise += dt
    if (now.down) this.down = this.down < 0 ? 0 : this.down + dt
    else if (this.down >= 0) {
      this.down = -1
      this.rise = 0
    }
    if (now.down) return
    if (now.slash !== undefined) {
      // 이어서 베면 팔이 가 있는 쪽에서 되돌려 벤다
      if (slash.t > 0.6) {
        slash.to = 1
        this.sweep.rest(-1)
      } else slash.to = -slash.to
      slash.yaw = now.slash
      slash.t = 0
    }
    if (now.call) {
      call.t = 0
      const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)]
      // 손이 짚을 자리는 세계에 못 박힌다: 걷는 중이면 앞을 짚고 지나간다
      const ahead = 0.34 + Math.hypot(this.v.x, this.v.z) * 0.1
      Object.assign(call, { x: this.x + s * ahead - c * 0.3, z: this.z + c * ahead + s * 0.3 })
    }
  }
  private struck(push: { x: number; z: number }, hard: number) {
    const far = Math.hypot(push.x, push.z) || 1
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)]
    const k = 4.6 + 4 * hard
    this.flinch.pitch.v += ((push.x * s + push.z * c) / far) * k
    this.flinch.roll.v -= ((push.x * c - push.z * s) / far) * k
    this.flinch.w = 0.6 + 0.4 * hard
  }

  private follow(dt: number) {
    const { rule, v } = this
    const w = 11
    const a = { x: w * w * (rule.x - this.x) + 2 * w * (rule.vx - v.x), z: w * w * (rule.z - this.z) + 2 * w * (rule.vz - v.z) }
    v.x += a.x * dt
    v.z += a.z * dt
    this.x += v.x * dt
    this.z += v.z * dt
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)]
    this.acc.ahead = a.x * s + a.z * c
    this.acc.side = a.x * c - a.z * s
  }
  private turn(dt: number) {
    const { rule, slash } = this
    const walking = Math.hypot(rule.vx, rule.vz) > 0.15
    if (this.down < 0) {
      if (walking) this.yawTo = Math.atan2(rule.vx, rule.vz)
      // 서서 벨 때는 온몸이 돌아선다
      else if (slash.t < 0.3 && Math.abs(angleTo(this.yawTo, slash.yaw)) > 40 * deg) this.yawTo = slash.yaw
    }
    const w = 13
    this.spin = clamp(this.spin + (w * w * angleTo(this.yaw, this.yawTo) - 2 * w * this.spin) * dt, -13, 13)
    this.yaw += this.spin * dt
  }
  /** 쓰러지는 동안 허리가 있는 자리 */
  private hipOver() {
    const ahead = fallen(this.down).shift[2] * smoothstep(0, 0.2, this.down)
    return { x: this.x + Math.sin(this.yaw) * ahead, z: this.z + Math.cos(this.yaw) * ahead }
  }

  private stance(dt: number): Pose {
    let p = this.walk(dt)
    this.strike(p, dt)
    this.wince(p, dt)
    p = this.press(p)
    if (this.rise < RISE) p = mixPose(p, CROUCH, 1 - smoothstep(0, this.go > 0.5 ? RISE * 0.55 : RISE, this.rise))
    if (this.down >= 0) p = mixPose(p, fallen(this.down), smoothstep(0, 0.2, this.down))
    return this.carry(p, dt)
  }

  /** 걷기와 서서 숨쉬기 */
  private walk(dt: number): Pose {
    const { gait, rule } = this
    const speed = Math.hypot(rule.vx, rule.vz)
    this.go += ((speed > 0.15 && this.down < 0 ? 1 : 0) - this.go) * (1 - Math.exp(-dt * 9))
    const go = this.go
    const run = gait.run * go
    // 왼발로 버티는 한가운데가 0
    const a = (gait.phase + gait.skip - gait.duty / 2) * TURN
    const ca = Math.cos(a)
    const twice = Math.cos(a * 2)

    // 나아갈 때는 앞으로 숙이고, 서도 책 무게만큼은 숙인다. 멈추면 책이 등을 떠민다
    const lean = this.lean.step(lerp(0.17, lerp(0.24, 0.38, run), go) - clamp(this.acc.ahead * 0.006, -0.22, 0.12), dt)
    const bank = this.bank.step(clamp(-this.spin * 0.022, -0.22, 0.22) * go, dt)
    const breath = Math.sin(this.t * 1.9) * (1 - go)
    const rest = Math.sin(this.t * 0.55) * (1 - go)

    // 허리: 달릴 때는 디딘 발 위에서 내려앉고, 걸을 때는 그 위로 넘어간다
    const bob = go * lerp(0.016 * twice, -PACE.bob * twice, run)
    const heave = this.heave(dt)
    const hip = this.high.step(Math.min(this.legRoom(), -lerp(0.022, lerp(0.03, PACE.drop, run), go) + bob + breath * 0.004 - heave * 0.05), dt)
    const hipYaw = -go * lerp(0.12, 0.2, run) * Math.sin(a + 1.2)

    const swing = go * lerp(0.7, 1, run) * Math.sin(a + 1.35)
    return pose({
      shift: [go * lerp(0.03, 0.014, run) * ca + rest * 0.02, hip, -0.02 - lean * 0.12],
      hip: [lean * 0.35, hipYaw, bank * 0.5 + go * 0.045 * ca + rest * 0.02],
      chest: [lean * 0.65 + breath * 0.016 - bob * 0.8 + heave * 0.06, -hipYaw * 1.7, bank * 0.5 - go * 0.06 * ca - rest * 0.025],
      head: [-lean * 0.72 - breath * 0.01, hipYaw * 0.7 + rest * 0.12, -bank * 0.6],
      hands: [
        // 왼손은 가슴의 끈을 쥔다
        hand([this.pack.grip[0], this.pack.grip[1] + heave * 0.03, this.pack.grip[2]], [0.9, -0.5, -0.5], 0.6),
        hand([-0.36 + 0.09 * Math.max(0, swing), lerp(1, lerp(1.02, 1.12, run), go) + 0.1 * swing * swing + 0.04 * swing, lerp(0.1, 0.14, go) + 0.3 * swing], [-0.55, -0.1, -0.85]),
      ],
      packShift: [0, heave * 0.05, 0],
    })
  }
  /** 서 있으면 가끔 어깨를 들썩여 책을 추어올린다: 살짝 앉았다가 튀어 오른다 (-1 앉음 ~ 1 오름) */
  private heave(dt: number) {
    this.hitch = this.go < 0.05 && this.slash.t > 1 && this.down < 0 ? this.hitch - dt : Math.max(this.hitch, 2.2)
    if (this.hitch < -0.6) this.hitch = 4 + 2.5 * Math.abs(Math.sin(this.t * 7))
    const t = -this.hitch
    return t <= 0 ? 0 : Math.sin(TURN * clamp(t / 0.6)) * -1 * (1 - smoothstep(0.45, 0.6, t)) * smoothstep(0, 0.12, t)
  }

  /** 베기: 빈손을 크게 내젓는다. 다리는 가던 대로 가고 윗몸만 벤 쪽으로 튼다 */
  private strike(p: Pose, dt: number) {
    const { slash } = this
    const s = this.sweep.step(slash.to, dt)
    const goal = slash.t < 0.34 ? 1 : 0
    slash.w += (goal - slash.w) * (1 - Math.exp(-dt * (goal ? 45 : 9)))
    // 등 뒤를 벨 때는 오른쪽으로 돌아본다 (베는 손이 오른손이다)
    let way = angleTo(this.yaw, slash.yaw)
    const edge = (slash.look > 0 ? 170 : 140) * deg
    if (way > edge) way -= TURN
    slash.look = way
    const twist = this.twist.step((goal ? clamp(way + 8 * deg, -80 * deg, 72 * deg) + s * 15 * deg : 0) * (goal ? 1 : slash.w), dt)
    if (slash.w < 0.004 && Math.abs(twist) < 0.004) return
    p.hip[1] += twist * 0.36
    p.chest[1] += twist * 0.64
    p.chest[0] += 0.1 * slash.w
    p.head[1] += clamp(way - twist, -0.8, 0.8) * slash.w
    // 어깨에서 부채꼴을 그린다: 오른쪽 위에서 왼쪽 아래로, 되돌아올 때는 거꾸로
    const turn = clamp(way + s * 68 * deg - (p.hip[1] + p.chest[1]), -135 * deg, 72 * deg)
    const far = lerp(0.44, 0.585, 1 - Math.min(1, s * s))
    const drop = -0.16 - 0.17 * s
    const flat = Math.sqrt(Math.max(0.05, far * far - drop * drop))
    const at: V3 = [-0.215 + Math.sin(turn) * flat, 1.46 + drop, Math.cos(turn) * flat]
    // 가슴을 가로지를 때는 옷 앞으로 돌아간다
    at[2] = Math.max(at[2], at[0] > -0.2 ? 0.3 : -0.45)
    const h = p.hands[1]
    p.hands[1] = { ...h, at: [lerp(h.at[0], at[0], slash.w), lerp(h.at[1], at[1], slash.w), lerp(h.at[2], at[2], slash.w)], elbow: [lerp(h.elbow[0], 0, slash.w), lerp(h.elbow[1], -0.25, slash.w), lerp(h.elbow[2], 0, slash.w)] }
  }

  /** 맞고 움찔하기: 밀린 쪽으로 꺾이고, 무릎이 접히고, 빈팔이 올라간다 */
  private wince(p: Pose, dt: number) {
    const { flinch } = this
    const [pitch, roll] = [flinch.pitch.step(0, dt), flinch.roll.step(0, dt)]
    flinch.w *= Math.exp(-dt * 6.5)
    const w = flinch.w
    p.hip[0] += pitch * 0.4
    p.hip[2] += roll * 0.4
    p.chest[0] += pitch * 0.6 + w * 0.18
    p.chest[2] += roll * 0.6
    p.head[0] += -pitch * 0.4 + w * 0.3
    p.shift[1] -= w * 0.13
    const h = p.hands[1]
    const k = smoothstep(0.1, 0.5, w) * (1 - this.slash.w)
    p.hands[1] = { ...h, at: [lerp(h.at[0], -0.3, k), lerp(h.at[1], 1.56, k), lerp(h.at[2], 0.36, k)] }
  }

  /** 땅 누르기: 서 있으면 주저앉아 두 손으로, 걷는 중이면 몸을 낮춰 한 손으로 짚고 지나간다 */
  private press(p: Pose): Pose {
    const { call } = this
    if (call.t > 0.8) return p
    const still = 1 - this.go
    const k = smoothstep(0, 0.08, call.t) * (1 - smoothstep(0.2, 0.2 + lerp(0.26, 0.42, still), call.t))
    const root = this.root
    const [s, c] = [Math.sin(root.yaw), Math.cos(root.yaw)]
    const [dx, dz] = [call.x - root.x, call.z - root.z]
    const palm: V3 = [c * dx - s * dz, this.ground(call.x, call.z) - root.y + 0.06, s * dx + c * dz]
    const stoop = pose({
      ...p,
      shift: [p.shift[0], Math.min(p.shift[1], -0.36), 0.04], hip: [0.75, p.hip[1], p.hip[2]], chest: [0.62, p.chest[1] * 0.5 + 0.35, p.chest[2] - 0.12], head: [-0.7, 0, 0], knees: 0.12,
      hands: [p.hands[0], hand([-0.3, 1.1, 0.4], [-1, 0.2, -0.3], 0, palm, 1)],
    })
    return mixPose(p, mixPose(stoop, CROUCH, still), k)
  }

  /** 등에 진 것: 몸이 솟고 꺼지고 돌 때마다 늦게 따라온다 */
  private carry(p: Pose, dt: number): Pose {
    const { load, pack } = this
    const hipV = (p.shift[1] - this.lastHip) / dt
    const hipA = clamp((hipV - this.hipV) / dt, -90, 90)
    this.lastHip = p.shift[1]
    this.hipV = hipV
    const twist = this.yaw + p.hip[1] + p.chest[1]
    const turning = clamp((twist - this.lastTwist) / dt, -14, 14)
    this.lastTwist = twist
    const still = this.down >= DOWN_FOR ? 0.2 : 1
    const [nod, roll, yaw, jolt] = [
      load.nod.step((-hipA * 0.002 - this.acc.ahead * 0.0045) * pack.nod[2] * still, dt),
      load.roll.step((p.chest[2] * 0.8 + this.acc.side * 0.004 + this.go * 0.06 * Math.sin((this.gait.phase + this.gait.skip) * TURN - 1.6)) * pack.roll[2] * still, dt),
      load.twist.step(-turning * 0.028 * pack.twist[2] * still, dt),
      load.jolt.step(clamp(-hipA * 0.0016, -0.05, 0.05) * pack.jolt[2] * still, dt),
    ]
    p.pack = [p.pack[0] + clamp(nod, -0.3, 0.3), p.pack[1] + clamp(yaw, -0.4, 0.4), p.pack[2] + clamp(roll, -0.35, 0.35)]
    p.packShift = [p.packShift[0], p.packShift[1] + clamp(jolt, -0.05, 0.06), p.packShift[2]]
    // 앉은 까마귀는 짐이 기우는 반대로 몸을 세운다
    p.extra = [0, 1].map((i): V3 => [-p.pack[0] * 0.7 + this.perch[i]!.step(clamp(-hipA * 0.004, -0.25, 0.25), dt), 0, -p.pack[2] * 0.8]) as [V3, V3]
    return p
  }

  /** 옷자락: 넓적다리에 반쯤 끌려가고, 나아가면 뒤로 밀리고, 돌면 벌어진다. 다리가 옷을 뚫을 만큼은 뒤처지지 않는다 */
  private skirt(dt: number) {
    const drag = clamp((this.v.x * Math.sin(this.yaw) + this.v.z * Math.cos(this.yaw)) * 0.045, -0.12, 0.22)
    const flare = clamp(Math.abs(this.spin) * 0.012 - this.hipV * 0.05, -0.05, 0.16)
    this.hem.forEach((h, i) => {
      const left = i === 0
      const [pitch, roll] = thighAngles(this.bones, left)
      const near = (v: number, to: number, room: number) => clamp(v, to - room, to + room)
      const a = near(h.pitch.step(near(pitch * 0.55 + drag, pitch, 0.4), dt), pitch, 0.48)
      const b = near(h.roll.step(near(roll * 0.7 + (left ? flare : -flare), roll, 0.16), dt), roll, 0.2)
      drape(this.bones, left, a, b)
    })
  }

  /** 디딘 다리가 닿는 한도: 허리가 이보다 높으면 발이 땅에서 뜬다 */
  private legRoom() {
    const g0 = this.ground(this.x, this.z)
    let room = 1
    for (const f of this.gait.feet) {
      if (!f.down) continue
      const tip = smoothstep(0, 0.8, f.roll)
      const away = Math.max(0, Math.hypot(f.x - this.x, f.z - this.z) - 0.05 - 0.12 * tip)
      room = Math.min(room, f.y - g0 + 0.12 + 0.08 * tip + Math.sqrt(Math.max(0.05, 0.735 ** 2 - away * away)) - 0.86)
    }
    return Math.max(-0.28, room)
  }
}
