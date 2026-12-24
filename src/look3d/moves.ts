import { Feats, type Deed } from './feats'
import { clamp, lerp, smoothstep, type V3 } from './models/clay'
import type { Pack, Sway } from './pack'
import { add, angleTo, B, blend, brush, child, drape, Gait, HEMS, LEG_LENGTH, mixHand, mixPose, PACE, solve, Spring, type Flat, type Hand, type Pose, type Rigid, type Root } from './rig'
import { Tome, type Near } from './tome'

/**
 * 주인공의 몸짓: 규칙이 알려 준 것(자리 · 벤 쪽 · 맞음 · 쓰러짐 · 부름 · 토르인가)을 온몸의 자세로 바꾼다.
 * 걸음 위에 베기 · 움찔 · 땅 누르기가 겹치고, 쓰러짐과 일어남은 온몸을 가져간다. 토르인 동안 짐은 등을 떠난다(tome.ts). 길이는 모델의 것이다.
 */

const TURN = Math.PI * 2
const deg = Math.PI / 180
/** 엎어진 발은 발끝으로 땅에 닿는다 */
const TIPTOE = 1.25
const NO_LIE = { turn: [0, 0, 0] as V3, shift: [0, 0, 0] as V3 }
/** 이만큼(모델 길이) 한 번에 옮겨지면 걸은 것이 아니다 */
const LEAP = 1.5

/** 규칙에서 읽어 넣는 것. 벤 쪽과 맞음과 부름은 그 일이 일어난 그때 한 번만 넣는다 */
export interface Seen extends Deed {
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
  /** 지금 토르다 */
  thor?: boolean
  /** 토르의 남은 유물 가운데 고른 것 */
  relic?: string | null
  /** 곁의 적과 적의 불: 떠 있는 책이 가리면 옅어진다 */
  near?: readonly Near[]
}

// ===== 자세 =====
const hand = (at: V3, elbow: V3, twist = 0, touch: V3 = [0, 0, 0], hold = 0): Hand => ({ at, elbow, twist, bend: 0, touch, hold })
const pose = (p: Partial<Pose>): Pose => ({
  shift: [0, 0, 0], hip: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0], hands: [hand([0.36, 1, 0.1], [0.55, -0.1, -0.85]), hand([-0.36, 1, 0.1], [-0.55, -0.1, -0.85])],
  knees: 0, packShift: [0, 0, 0], pack: [0, 0, 0], extra: [[0, 0, 0], [0, 0, 0]], ...p,
})
/** 자리를 옮기는 손은 가슴 앞으로 돌아간다: 어깨에 붙어 지나가면 팔꿈치가 바깥으로 꺾인다 */
const detour = (k: number) => 0.34 * Math.sin(Math.PI * k)
/** 주저앉아 두 손으로 땅을 짚는다: 엎어졌다 일어날 때 거쳐 간다 */
const CROUCH = pose({
  shift: [0, -0.46, 0.14], hip: [0.3, 0, 0], chest: [1.12, 0, 0], head: [-0.6, 0, 0], knees: 0.25,
  hands: [hand([0.4, 1.1, 0.4], [1, 0.3, -0.4], 0, [0.36, 0.05, 0.62], 1), hand([-0.4, 1.1, 0.4], [-1, 0.3, -0.4], 0, [-0.36, 0.05, 0.62], 1)],
})
/** 쓰러지는 차례: [때, 자세]. 무릎이 풀리고 → 손을 짚고 → 책에 눌려 엎어진다 */
const FALL: readonly (readonly [number, Pose])[] = [
  [0.2, pose({ shift: [0, -0.34, 0.06], hip: [0.45, 0, 0.05], chest: [0.5, 0, 0], head: [0.2, 0, 0], knees: 0.15, hands: [hand([0.34, 1.15, 0.42], [0.8, -0.4, -0.4]), hand([-0.34, 1.15, 0.42], [-0.8, -0.4, -0.4])], pack: [0.08, 0, 0] })],
  [0.44, pose({ shift: [0, -0.56, 0.34], hip: [1.15, 0, 0.08], chest: [0.35, 0, 0], head: [-0.2, 0.2, 0], knees: 0.5, hands: [hand([0.36, 1.4, 0.45], [1, 0.1, -0.3], 0, [0.32, 0.06, 0.92], 1), hand([-0.36, 1.4, 0.45], [-1, 0.1, -0.3], 0, [-0.34, 0.06, 0.98], 1)], pack: [0.24, 0, 0] })],
  [0.66, pose({ shift: [0, -0.7, 0.7], hip: [1.6, 0, 0.1], chest: [-0.06, 0, 0], head: [-0.3, 0.9, 0], knees: 0.7, hands: [hand([0.42, 1.62, 0.2], [1, 0.1, 0]), hand([-0.5, 1.72, 0.12], [-1, 0.2, 0])], pack: [-0.02, 0, 0.14] })],
  [0.88, pose({ shift: [0, -0.695, 0.72], hip: [1.57, 0, 0.12], chest: [-0.02, 0, 0], head: [-0.25, 1, 0], knees: 0.6, hands: [hand([0.44, 1.6, 0.18], [1, 0.1, 0]), hand([-0.52, 1.74, 0.1], [-1, 0.2, 0])], pack: [0, 0, 0.44], packShift: [0, -0.09, 0] })],
]
function fallen(t: number): Pose {
  const i = FALL.findIndex(([at]) => t < at)
  if (i < 0) return FALL[FALL.length - 1]![1]
  if (i === 0) return FALL[0]![1]
  const [[t0, a], [t1, b]] = [FALL[i - 1]!, FALL[i]!]
  return mixPose(a, b, smoothstep(t0, t1, t))
}
/** 이만큼 지나면 엎어져 있다 */
const DOWN_FOR = 0.88
/** 토르가 된 뒤 책이 활짝 펼쳐지는 때 */
const GUST = 0.26
/** 일어나기: 이때까지 땅을 밀어 몸을 들고, 그 뒤로 무릎을 편다 */
const PUSH = 0.45
const RISE = 1.15
/** 휘두르는 순간에 주는 첫 빠르기: 팔이 몸을 가로지르는 정도(초당), 어깨가 도는 각(라디안/초), 온몸을 내딛는 거리(미터/초) */
const SNAP = { arm: 16, twist: 6, lunge: 4 }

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
  /** 되돌 때 도는 쪽 (0이면 가까운 쪽) */
  private round = 0
  private t = 0
  private started = false
  private go = 0

  private readonly lean = new Spring(1.5, 0.5, 0.23)
  private readonly bank = new Spring(1.6, 0.6)
  private readonly high = new Spring(5, 0.8)
  private readonly room = new Spring(9, 1)
  private lastHip = 0
  private hipV = 0
  private lastTwist = 0
  private readonly load: Record<'nod' | 'roll' | 'twist' | 'jolt', Spring>
  private readonly perch = [new Spring(3.1, 0.25), new Spring(3.7, 0.25)] as const
  private readonly hem = HEMS.map(() => ({ out: new Spring(3.2, 0.42), side: new Spring(3, 0.4) }))

  /** 베기: 벤 쪽(세계), 지금 휘두르는 팔(1 왼팔, -1 오른팔), 벤 뒤로 흐른 시간, 온몸을 실은 정도 */
  private slash = { yaw: 0, arm: 1, t: 9, w: 0, look: 0, blow: 0 }
  /** 팔마다: 휘두르기에 끌린 정도와, 바깥(0)에서 몸을 가로질러(1) 어디까지 왔나 */
  private readonly arms = [1, -1].map((side) => ({ side, w: 0, sweep: new Spring(3.8, 0.75) }))
  private readonly twist = new Spring(3.4, 0.8)
  /** 벤 쪽으로 온몸을 내딛는 거리 (미터) */
  private readonly lunge = new Spring(2.6, 0.7)
  /** 움찔: 밀린 쪽으로 몸이 꺾였다 돌아온다 */
  private readonly flinch = { pitch: new Spring(2, 0.42), roll: new Spring(2, 0.42), w: 0 }
  private call = { t: 9, x: 0, z: 0, side: 1 }
  private down = -1
  private rise = 9
  /** 토르인 동안 등을 떠나 있는 짐 (늘 등에 있는 짐이면 없다), 짐의 무게가 등에 실린 정도, 토르가 된 뒤로 흐른 시간 */
  readonly tome?: Tome
  private burden = 1
  private gift = 9
  /** 가끔 책을 추어올린다 */
  private hitch = 3
  /** 고른 유물의 몸짓 */
  private readonly feats = new Feats()

  constructor(
    private readonly ground: (x: number, z: number) => number,
    private readonly pack: Pack,
  ) {
    this.gait = new Gait(ground)
    const spring = ([hz, damp]: Sway) => new Spring(hz, damp)
    this.load = { nod: spring(pack.nod), roll: spring(pack.roll), twist: spring(pack.twist), jolt: spring(pack.jolt) }
    if (pack.loft) this.tome = new Tome(pack.loft)
  }
  get root(): Root {
    return { x: this.x, y: this.ground(this.x, this.z), z: this.z, yaw: this.yaw }
  }
  /** 엎어진 정도: 0 섰다 ~ 1 엎어졌다 */
  get flat() {
    return this.down < 0 ? 1 - smoothstep(0, PUSH, this.rise) : smoothstep(0.25, DOWN_FOR, this.down)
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
    const { feats } = this
    const course = { x: rule.vx, z: rule.vz }
    feats.step(now, course, dt)
    this.follow(feats.lag(course), dt)
    this.turn(dt)
    this.t += dt
    if (now.haul !== undefined && this.down < 0) this.gait.dig(this, course, now.haul, feats.lead, this.yaw)
    if (this.down >= 0) this.gait.fall(this.hipOver(), this.yaw, TIPTOE * smoothstep(0.1, 0.55, this.down), dt)
    else this.gait.step(this, course, this.yawTo, dt, feats.aside(this.yaw))
    const p = this.stance(dt)
    this.bones = solve(p, this.gait.feet, this.root, this.pack.at, this.pack.riders)
    this.carryOff(p, now, dt)
    this.skirt(dt)
  }

  /** 토르인 동안 짐은 등을 떠나 있다. 빈 고리와 끈은 등에 눕고, 돌아온 짐은 등을 떠민다 */
  private carryOff(p: Pose, now: Seen, dt: number) {
    const { tome, bones, pack } = this
    if (!tome) return
    const was = tome.home
    if (tome.step(bones[B.pack]!, this.root, this.v, { up: !!now.thor && !now.down, turn: !!now.relic, near: now.near ?? [] }, dt)) this.load.nod.v -= 3
    // 처음부터 토르면(중간에 끼운 화면) 떠오르는 참 없이 떠 있다
    const first = this.t <= dt
    if (was && !tome.home && !first) this.gift = 0
    this.burden += ((tome.home ? 1 : 0) - this.burden) * (first ? 1 : 1 - Math.exp(-dt * (tome.home ? 20 : 8)))
    tome.put(bones, this.root)
    // 책이 떠난 고리와 끈은 등에 납작하게 눕는다
    const { turn, shift } = pack.lie ?? NO_LIE
    if (!tome.home) bones[B.pack] = child(bones[B.chest]!, pack.at, blend(turn, p.pack, this.burden), blend([0, 0, shift[2]], p.packShift, this.burden))
  }

  /** 일어난 일을 적어 둔다 */
  private notice(now: Seen, dt: number) {
    const { slash, call } = this
    slash.t += dt
    call.t += dt
    // 책이 활짝 펼쳐지는 바람에 자락이 들린다
    if (this.gift < GUST && this.gift + dt >= GUST) for (const h of this.hem) [h.out.v, h.side.v] = [h.out.v + 5, h.side.v + 3]
    this.gift += dt
    // 일어나자마자 걸으면 서두른다
    this.rise += dt * lerp(1, 2.6, this.go)
    if (now.down) this.down = this.down < 0 ? 0 : this.down + dt
    else if (this.down >= 0) {
      this.down = -1
      this.rise = 0
      for (const f of this.gait.feet) f.roll = TIPTOE
    }
    if (now.down) return
    if (now.slash !== undefined) {
      // 두 팔을 번갈아 휘두른다: 한 팔이 끝난 자리에서 다른 팔이 나온다. 처음은 오른팔이다
      slash.arm = slash.t > 0.6 ? -1 : -slash.arm
      slash.yaw = now.slash
      slash.t = 0
      // 규칙은 휘두르는 순간에 맞았다고 친다: 겨누고 있던 팔이 한두 장 만에 몸 앞을 지나고, 어깨가 함께 돈다
      this.arms.find((arm) => arm.side === slash.arm)!.sweep.v += SNAP.arm
      this.twist.v -= slash.arm * SNAP.twist
      this.lunge.v += SNAP.lunge
    }
    // 토르가 되는 참에는 두 팔이 이미 벌어져 있다
    if (now.call && this.gift > 1.1 && !this.feats.busy) {
      call.t = 0
      const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)]
      // 화면에서 먼 손으로 짚는다: 책이 그쪽으로 기울어 몸이 가리지 않는다. 짚을 자리는 세계에 못 박혀, 걷는 중이면 앞을 짚고 지나간다
      call.side = s > -0.2 ? 1 : -1
      const [ahead, out] = [0.42 + Math.hypot(this.v.x, this.v.z) * 0.17, call.side * 0.3]
      Object.assign(call, { x: this.x + s * ahead + c * out, z: this.z + c * ahead - s * out })
    }
  }
  private struck(push: { x: number; z: number }, hard: number) {
    this.flinch.w = lerp(0.3, 1, hard)
    // 닿기만 해서 다칠 때는 밀리지 않는다: 그때는 꺾이지 않고 움츠러들기만 한다
    const far = Math.hypot(push.x, push.z)
    if (far < 0.03) return
    const k = ((5.5 + 7.5 * hard) * smoothstep(0.03, 0.15, far)) / far
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)]
    this.flinch.pitch.v += (push.x * s + push.z * c) * k
    this.flinch.roll.v -= (push.x * c - push.z * s) * k
  }

  private follow(lag: Flat, dt: number) {
    const { rule, v } = this
    const w = 11
    const a = { x: w * w * (rule.x - lag.x - this.x) + 2 * w * (rule.vx - v.x), z: w * w * (rule.z - lag.z - this.z) + 2 * w * (rule.vz - v.z) }
    v.x += a.x * dt
    v.z += a.z * dt
    this.x += v.x * dt
    this.z += v.z * dt
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)]
    this.acc.ahead = a.x * s + a.z * c
    this.acc.side = a.x * c - a.z * s
  }
  private turn(dt: number) {
    const { rule, slash, feats } = this
    const walking = Math.hypot(rule.vx, rule.vz) > 0.15
    let to = this.yawTo
    if (this.down < 0) {
      if (feats.facing !== undefined) to = feats.facing
      else if (walking) to = Math.atan2(rule.vx, rule.vz)
      // 서서 벨 때는 온몸이 돌아선다
      else if (slash.t < 0.3 && Math.abs(angleTo(to, slash.yaw)) > 40 * deg) to = slash.yaw
    }
    let way = angleTo(this.yaw, to)
    if (to !== this.yawTo) {
      // 옆을 보다가 되돌 때는 얼굴이 보이는 쪽(화면 앞)으로 돈다
      const across = Math.sin(this.yaw)
      this.round = Math.abs(way) > 160 * deg && Math.abs(across) > 0.3 ? -Math.sign(across) : 0
      this.yawTo = to
    }
    if (this.round && Math.abs(way) > 150 * deg) way = this.round * Math.abs(way)
    const w = 13
    this.spin = clamp(this.spin + (w * w * way - 2 * w * this.spin) * dt, -13, 13)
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
    p = this.awaken(p)
    // 깊이 숙이면 책이 머리를 덮는다: 달리고 베느라 숙는 것은 어느 만큼부터 덜하고, 맞은 순간에만 그보다 홱 꺾인다
    const over = p.hip[0] + p.chest[0] - 0.44
    if (over > 0) p.chest[0] -= over - 0.2 * Math.tanh(over / 0.2)
    this.feats.pose(p, this.yaw, [this.arms[0]!.w, this.arms[1]!.w])
    this.wince(p, dt)
    p = this.press(p)
    if (this.rise < RISE) p = mixPose(p, mixPose(fallen(DOWN_FOR), CROUCH, smoothstep(0, PUSH, this.rise)), 1 - smoothstep(PUSH, RISE, this.rise))
    if (this.down >= 0) {
      p = mixPose(p, fallen(this.down), smoothstep(0, 0.2, this.down))
      // 엎어져 있어도 숨은 쉰다: 책이 오르내린다
      p.shift[1] += 0.014 * Math.sin((this.down - DOWN_FOR) * 3.4) * smoothstep(DOWN_FOR, DOWN_FOR + 0.4, this.down)
    }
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

    // 나아갈 때는 앞으로 숙이고, 서도 책 무게만큼은 숙인다. 나서는 참에는 책이 뒤에서 잡아당기고, 멈추면 책이 등을 떠민다. 책이 떠나면 허리를 편다
    const jerk = clamp(-this.acc.ahead * 0.012, -0.45, 0.9)
    const load = this.burden
    // 뒷걸음칠 때는 뒤로 기대고, 허리와 두 팔도 거꾸로 엇갈린다
    const { fore } = gait
    const lean = this.lean.step(lerp(lerp(0.02, lerp(0.1, 0.24, run) * (fore > 0 ? fore : fore * 0.5), go), lerp(0.26, lerp(0.32, 0.46, run), go), load) + jerk, dt)
    const bank = this.bank.step(clamp(-this.spin * 0.022, -0.22, 0.22) * go, dt)
    const breath = Math.sin(this.t * 1.9) * (1 - go)
    const rest = Math.sin(this.t * 0.55) * (1 - go)

    // 달릴 때는 디딘 발 위에서 눌렸다가 솟고, 걸을 때는 그 위로 넘어간다
    const bob = -go * lerp(...PACE.bob, run) * twice
    const heave = this.heave(dt)
    // 나설 때와 멈출 때 무릎을 낮춘다
    const dip = clamp(Math.abs(this.acc.ahead) * 0.0035, 0, 0.12)
    const low = this.high.step(Math.max(-0.19, -lerp(0.04, lerp(...PACE.drop, run), go) - dip) + breath * 0.004 - heave * 0.05, dt)
    const hip = this.room.step(Math.min(0, this.legRoom() - low - bob), dt) + low + bob
    const hipYaw = -go * fore * lerp(0.12, 0.22, run) * Math.sin(a + 1.2)
    // 딛는 발 위로 몸과 짐이 번갈아 실린다
    const side = go * ca

    const swing = go * fore * lerp(0.7, 1, run) * Math.sin(a + 1.35)
    const [gx, gy, gz] = this.pack.grip
    const grip = (s: number) => hand([s * gx, gy + heave * 0.03 - bob * 0.25, gz], [s * 0.5, -1 + s * swing * 0.2, -0.35 - s * swing * 0.3], s * 0.6)
    const loose = hand([-0.36, 1, 0.1], [-0.55, -0.1, -0.85])
    // 짐이 없으면 두 팔이 다리와 엇갈려 흔들린다: 걸을 때는 늘어뜨리고 달릴 때는 팔꿈치를 굽힌다
    const free = (s: number) => {
      const k = s * swing
      const [ahead, back] = [clamp(k), clamp(-k)]
      const at: V3 = [s * (0.4 - lerp(0.05, 0.17, run) * ahead - 0.02 * back), lerp(1.02, 1.16, run * go) + lerp(0.05, 0.2, run) * ahead - lerp(0, 0.04, run) * back + breath * 0.006, 0.1 + lerp(0.2, 0.28, run) * ahead - lerp(0.24, 0.3, run) * back]
      return hand(at, [s * 0.5, -0.1, -0.85], s * -0.25)
    }
    return pose({
      shift: [side * lerp(0.03, 0.07, run) + rest * 0.02, hip, -0.02 - lean * 0.12],
      hip: [lean * 0.35, hipYaw, bank * 0.5 + side * 0.07 + rest * 0.02],
      // 무거운 짐을 지면 윗몸은 거의 돌지 않는다
      chest: [lean * 0.65 + breath * 0.016 - bob * 0.3 + heave * 0.06, -hipYaw * lerp(2.1, 1.2, load), bank * 0.5 - side * lerp(0.12, 0.19, load) - rest * 0.025],
      head: [-lean * 0.7 - breath * 0.01 + bob * 0.4, hipYaw * 0.2 + rest * 0.12, -bank * 0.6 + side * 0.09],
      // 왼손은 늘 가슴의 끈을 쥐고, 오른손은 걸을 때 쥔다
      hands: [mixHand(free(1), grip(1), load), mixHand(free(-1), mixHand(loose, grip(-1), smoothstep(0.1, 0.7, go)), load)],
      packShift: [0, heave * 0.05, 0],
    })
  }
  /** 서 있으면 가끔 어깨를 들썩여 책을 추어올린다: 살짝 앉았다가 튀어 오른다 (-1 앉음 ~ 1 오름) */
  private heave(dt: number) {
    this.hitch = this.go < 0.05 && this.slash.t > 1 && this.down < 0 ? this.hitch - dt : Math.max(this.hitch, 2.2)
    if (this.hitch < -0.6) this.hitch = 4 + 2.5 * Math.abs(Math.sin(this.t * 7))
    const t = -this.hitch
    return t <= 0 || this.burden < 0.99 ? 0 : Math.sin(TURN * clamp(t / 0.6)) * -1 * (1 - smoothstep(0.45, 0.6, t)) * smoothstep(0, 0.12, t)
  }

  /** 베기: 빈손을 번갈아 크게 휘두른다. 다리는 가던 대로 가고 윗몸이 등의 짐째로 돌아간다 */
  private strike(p: Pose, dt: number) {
    const { slash } = this
    const on = slash.t < 0.34
    slash.w += ((on ? 1 : 0) - slash.w) * (1 - Math.exp(-dt * (on ? 45 : 9)))
    slash.blow += ((slash.t < 0.1 ? 1 : 0) - slash.blow) * (1 - Math.exp(-dt * 24))
    // 등 뒤를 벨 때는 돌아보던 쪽으로 계속 돈다
    let way = angleTo(this.yaw, slash.yaw)
    if (way * slash.look < 0 && Math.abs(way) > 140 * deg) way -= Math.sign(way) * TURN
    slash.look = way
    // 휘두르는 팔이 몸을 가로지르는 쪽으로 어깨가 돈다. 등을 화면에 보이며 도는 쪽이면 조금만 돈다: 책이 팔을 가린다
    const aim = clamp(way, -70 * deg, 70 * deg)
    const flank = Math.sin(this.yaw + aim)
    const wind = -slash.arm * (flank * slash.arm < -0.4 ? 6 : 30) * deg
    const twist = this.twist.step(on ? aim + wind : 0, dt)
    if (slash.w > 0.004 || Math.abs(twist) > 0.004) {
      p.hip[1] += twist * 0.36
      p.chest[1] += twist * 0.64
      // 치켜들 때는 몸을 일으키고 내려칠 때는 온몸을 싣는다
      const [left, right] = this.arms.map((arm) => arm.sweep.x) as [number, number]
      p.chest[0] += lerp(lerp(-0.06, 0.1, slash.blow), lerp(-0.24, 0.16, slash.blow), Math.abs(flank)) * slash.w
      p.head[2] += clamp(left - right, -1, 1) * 0.2 * Math.abs(flank) * slash.w
      p.head[1] += clamp(way - twist, -0.8, 0.8) * slash.w
    }
    // 벤 쪽으로 온몸이 쏠린다. 발은 디딘 데 그대로 있다
    const far = this.lunge.step(0, dt)
    p.shift[0] += Math.sin(way) * far
    p.shift[2] += Math.cos(way) * far
    this.arms.forEach((arm, i) => {
      const { side } = arm
      const live = on && slash.arm === side
      // 한 팔이 휘두르는 동안 다른 팔은 바깥으로 돌아가 다음 차례를 겨눈다
      arm.w += ((on ? 1 : 0) - arm.w) * (1 - Math.exp(-dt * (live ? 45 : 11)))
      const u = arm.sweep.step(live ? 1 : 0, dt)
      if (arm.w < 0.004) return
      // 어깨에서 부채꼴을 그린다: 바깥에서 몸 앞을 가로지른다. 책에 팔이 걸리지 않을 만큼만 뒤로 간다
      const chest = p.hip[1] + p.chest[1]
      const turn = side * clamp(side * (way + side * lerp(108, -40, u) * deg - chest), -72 * deg, 100 * deg)
      const far = live ? 0.58 : lerp(0.56, 0.36, Math.sin(Math.PI * clamp(u)))
      const drop = lerp(0.12, -0.26, u)
      const flat = Math.sqrt(far * far - drop * drop)
      // 옆모습에서는 가로지르는 팔이 몸에 가린다: 머리 위에서 앞으로 내려치게 부채꼴을 세운다. 다 친 팔은 몸이 숙어도 앞을 가리킨다
      const [up, ahead] = [lerp(118 * deg, p.hip[0] + p.chest[0] - 14 * deg, u), clamp(way - chest, -1, 1) + side * lerp(0.2, 0, u)]
      const wide = side * 0.42 * (1 - u)
      const reach = blend([Math.sin(turn) * flat, drop, Math.cos(turn) * flat], [Math.sin(ahead) * Math.cos(up) * far + Math.sin(wide) * Math.sin(up) * far, Math.sin(up) * Math.cos(wide) * far, Math.cos(ahead) * Math.cos(up) * far], smoothstep(0.35, 0.85, Math.abs(flank)))
      const at: V3 = [side * 0.215 + reach[0], 1.46 + reach[1], reach[2]]
      // 가슴을 가로지를 때는 옷 앞으로 돌아간다
      if (at[0] * side < 0.2 && at[1] < 1.6) at[2] = Math.max(at[2], 0.3)
      const h = p.hands[i]!
      p.hands[i] = { ...h, at: [lerp(h.at[0], at[0], arm.w), lerp(h.at[1], at[1], arm.w), lerp(h.at[2], at[2], arm.w) + detour(arm.w)], elbow: [lerp(h.elbow[0], 0, arm.w), lerp(h.elbow[1], -0.25, arm.w), lerp(h.elbow[2], 0, arm.w)], twist: h.twist * (1 - arm.w) }
    })
  }

  /** 토르가 되는 순간: 움츠렸다가(얼굴은 들고 있다), 책이 펼쳐지는 때에 맞춰 가슴을 열고 두 팔을 벌린다. 다리는 가던 대로 간다 */
  private awaken(p: Pose): Pose {
    const t = this.gift
    if (t > 1.6) return p
    const curl = smoothstep(0, 0.1, t) * (1 - smoothstep(0.14, 0.32, t))
    const wide = smoothstep(0.16, 0.42, t) * (1 - smoothstep(1, 1.6, t))
    const both = (f: (s: number) => Hand): [Hand, Hand] => [f(1), f(-1)]
    const shut = pose({ ...p, shift: [p.shift[0], p.shift[1] - 0.12, p.shift[2]], hip: [p.hip[0] + 0.15, p.hip[1], p.hip[2]], chest: [p.chest[0] + 0.3, p.chest[1], p.chest[2]], head: [-0.42, 0, 0], hands: both((s) => hand([s * 0.12, 1.3, 0.32], [s * 0.8, -0.8, -0.2])) })
    const spread = pose({ ...p, hip: [p.hip[0] * 0.3 - 0.06, p.hip[1], p.hip[2]], chest: [p.chest[0] * 0.2 - 0.3, p.chest[1] * 0.4, p.chest[2] * 0.5], head: [-0.14, 0, 0], hands: both((s) => hand([s * 0.62, 0.98, 0.16], [s * 0.5, -0.2, -0.7], s * -1.2)) })
    return mixPose(mixPose(p, shut, curl), spread, wide)
  }

  /** 맞고 움찔하기: 밀린 쪽으로 홱 꺾이면서 몸을 움츠리고, 끈을 놓친 두 팔로 얼굴을 가리고, 무릎이 접힌다 */
  private wince(p: Pose, dt: number) {
    const { flinch } = this
    const [pitch, roll] = [flinch.pitch.step(0, dt), flinch.roll.step(0, dt)].map((v) => Math.min(v, 0.25 + v * 0.2)) as [number, number]
    flinch.w *= Math.exp(-dt * 5)
    const w = flinch.w
    p.hip[0] += pitch * 0.4
    p.hip[2] += roll * 0.4
    p.chest[0] += pitch * 0.6 + w * 0.2
    p.chest[2] += roll * 0.6
    p.head[0] += pitch * 0.35 + w * 0.35
    p.head[2] += roll * 0.4
    p.shift[1] -= w * 0.16
    this.arms.forEach(({ side, w: busy }, i) => {
      const h = p.hands[i]!
      const k = smoothstep(0.15, 0.55, w) * (1 - busy)
      p.hands[i] = mixHand(h, hand([side * 0.1, 1.74 + side * 0.05, 0.31 - side * 0.03], [side * 0.8, -1, 0.2], side * 0.5), k)
    })
  }

  /** 땅 누르기: 주저앉으며 한 손으로 땅을 짚고, 벼락을 부르는 다른 손은 하늘로 뻗는다. 걷는 중이면 짚고 지나간다 */
  private press(p: Pose): Pose {
    const { call } = this
    if (call.t > 0.9) return p
    const still = 1 - this.go
    const k = smoothstep(0, lerp(0.1, 0.13, still), call.t) * (1 - smoothstep(0.24, 0.24 + lerp(0.26, 0.4, still), call.t))
    const root = this.root
    const [s, c] = [Math.sin(root.yaw), Math.cos(root.yaw)]
    const [dx, dz] = [call.x - root.x, call.z - root.z]
    const { side } = call
    const palm: V3 = [c * dx - s * dz, this.ground(call.x, call.z) - root.y + 0.06, s * dx + c * dz]
    const down = hand([side * 0.3, 1.1, 0.4], [side, 0.2, -0.3], 0, palm, 1)
    const up = hand([-side * 0.3, 1.9, 0.2], [-side * 0.3, -1, -0.2], 0, [-side * 0.27, 1.44 + still * 0.06, 0.26], 1)
    const low = pose({
      ...p,
      // 서 있으면 무릎으로 더 깊이 앉고 등은 덜 굽힌다
      shift: [p.shift[0], Math.min(p.shift[1], -0.36 - still * 0.12), 0.1], hip: [-0.15, p.hip[1] * 0.5, -side * 0.14], chest: [1.1 - still * 0.16, side * 0.3, -side * 0.44], head: [-0.45, 0, side * 0.3], knees: 0.3 + still * 0.25,
      hands: side > 0 ? [down, up] : [up, down],
    })
    const now = mixPose(p, low, k)
    const { at, touch } = now.hands[side > 0 ? 1 : 0]
    at[2] += detour(k)
    touch[2] += detour(k)
    return now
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
    const sway = (key: keyof typeof load, to: number) => {
      const [, , size, from, until] = pack[key]
      return clamp(load[key].step(to * size * still * this.burden, dt), from, until)
    }
    // 몸이 꺼지면 짐은 들리고, 박차고 나가면 뒤에 남는다
    const nod = sway('nod', this.acc.ahead * 0.0045 - hipA * 0.0012)
    const roll = sway('roll', (p.chest[2] + p.hip[2]) * 0.5 + this.acc.side * 0.004)
    const yaw = sway('twist', -turning * 0.028)
    p.pack = [p.pack[0] + nod, p.pack[1] + yaw, p.pack[2] + roll]
    p.packShift = [p.packShift[0], p.packShift[1] + sway('jolt', -hipA * 0.0013), p.packShift[2]]
    // 매달려 있던 짐은 몸이 깊이 숙으면 등에 눕는다
    const { turn, shift } = pack.lie ?? NO_LIE
    const bow = smoothstep(0.55, 1.2, p.hip[0] + p.chest[0])
    p.pack = add(p.pack, turn, bow)
    p.packShift = add(p.packShift, shift, bow)
    // 앉은 까마귀는 짐이 기우는 반대로 몸을 세운다
    p.extra = [0, 1].map((i): V3 => [-p.pack[0] * 0.7 + this.perch[i]!.step(clamp(-hipA * 0.004, -0.25, 0.25), dt), 0, -p.pack[2] * 0.8]) as [V3, V3]
    return p
  }

  /** 옷자락: 허리띠에 늘어져 나아가면 뒤로 나부끼고, 돌면 벌어지고, 다리가 닿으면 그만큼 밀려났다가 떨어진다 */
  private skirt(dt: number) {
    const wind = clamp((this.v.x * Math.sin(this.yaw) + this.v.z * Math.cos(this.yaw)) * 0.05, -0.15, 0.26)
    const flare = clamp(Math.abs(this.spin) * 0.014 - this.hipV * 0.09, -0.08, 0.24)
    const free = this.hem.map((h, i) => ({ out: h.out.step(flare - HEMS[i]![1] * wind, dt), side: h.side.step(flare, dt) }))
    brush(this.bones, free).forEach((to, i) => {
      // 차인 자락은 차인 빠르기의 얼마만큼 더 날렸다가 떨어진다
      for (const key of ['out', 'side'] as const) {
        const [hem, kick] = [this.hem[i]![key], to[key] - free[i]![key]]
        if (kick <= 0) continue
        hem.x = to[key]
        hem.v = Math.max(hem.v, Math.min(5, (kick / dt) * 0.4))
      }
      drape(this.bones, i, to)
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
      room = Math.min(room, f.y - g0 + 0.12 + 0.08 * tip + Math.sqrt(Math.max(0.05, (LEG_LENGTH * 0.99) ** 2 - away * away)) - 0.86)
    }
    return Math.max(-0.28, room)
  }
}
