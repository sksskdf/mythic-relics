import * as THREE from 'three'

import type { Run, RunEvent, Telegraph } from '../game/run'
import { Painter, type Batch } from './draw'
import type { Land } from './land'
import { GOLD, Marks, SHAPE, type Lights } from './marks'
import { clamp, lerp, smoothstep, type Baked, type V3 } from './models/clay'
import { ARM, BONE, BONES, JOINT, SKULL, type SageKit } from './models/sage'
import { LOFT, Roots, type Cast } from './roots'

/**
 * 밤숲의 수호자, 사슴뿔 현자. 규칙은 자리와 때만 알려 주므로 몸짓은 여기서 만든다.
 * 치는 때는 규칙의 예고가 남긴 시간에서 읽는다: 손이 땅에 닿는 걸음이 곧 맞는 걸음이다.
 */

// ===== 자세 =====
/** 손 하나: 손목의 자리, 손끝이 가는 쪽, 손바닥이 보는 쪽. 몸에서 본 것이고 왼손도 오른손의 것으로 적는다 */
type Grip = readonly [wrist: V3, finger: V3, palm: V3]
/** 자세를 이루는 값의 자리. 뒤로 오른손 아홉, 왼손 아홉이 붙는다 */
const P = {
  /** 눌린 정도(1이 선 키)와 땅에서 뜬 높이 */
  squash: 0, lift: 1,
  /** 허리를 숙인 각과 고개를 숙인 각 (고개는 땅에서 잰다) */
  bow: 2, nod: 3,
  /** 어깨를 튼 각, 옆으로 기운 각, 고개를 돌린 각 */
  twist: 4, roll: 5, look: 6,
  /** 눈이 켜진 정도 */
  eyes: 7,
} as const
const HAND = 8
const GRIP = 9
type Pose = number[]
const pose = (squash: number, lift: number, bow: number, nod: number, right: Grip, left = right): Pose => [squash, lift, bow, nod, 0, 0, 0, 0, ...right.flat(), ...left.flat()]
const between = (a: Pose, b: Pose, body: number, hands = body): Pose => a.map((v, i) => lerp(v, b[i]!, i < HAND ? body : hands))

const DOWN: V3 = [0, -1, 0]
const FLAT = (x: number, y: number, z: number): Grip => [[x, y, z], [0, -0.12, 1], DOWN]
/** 땅을 짚은 손의 손목 높이 */
export const PRESS = 0.22
const STAND = pose(1, 0, 0, 0.16, [[1.3, 0.6, 1.12], [0.05, -0.85, 0.5], [0, -0.5, -0.85]])
const TRAP = {
  up: pose(1.08, 0, -0.33, -0.24, [[1.72, 4.1, 0.78], [0.15, 1, 0], [0, 0, 1]]),
  down: pose(0.8, 0, 0.63, 0.42, FLAT(1.08, PRESS, 2.55)),
}
const STOMP = {
  up: pose(1.12, 0, -0.28, -0.3, [[2.15, 3.6, 0.3], [0.7, 0.7, 0], [0, 0, 1]]),
  down: pose(0.72, 0, 0.45, 0.35, [[1.75, PRESS, 1.35], [0.9, -0.12, 0.4], DOWN]),
}
const SLAM = {
  up: pose(1.03, 0, -0.15, -0.05, [[1.25, 4, 0.5], [0, 1, 0], [0, 0, 1]], FLAT(1.25, PRESS, 1.55)),
  down: pose(0.84, 0, 0.55, 0.4, FLAT(0.2, PRESS, 1.75), FLAT(1.25, PRESS, 1.55)),
}
const ROCKS = {
  scoop: pose(0.9, 0, 0.3, 0.3, [[1.5, 0.45, 1.5], [0, 0, 1], [0, 1, 0]]),
  carry: pose(1.04, 0, -0.15, -0.1, [[2, 3.1, 1], [1, 0.2, 0], [0, 1, 0]]),
  throw: pose(0.95, 0, 0.35, 0.25, [[1.25, 1.55, 2.15], [0, 0.2, 1], [0, -1, 0.2]]),
}
const RAGE = {
  shut: pose(0.88, 0, 0.42, 0.55, [[0.95, 1, 1.25], [-0.4, 0.7, 0.5], [0, 0, -1]]),
  open: pose(1.12, 0, -0.32, -0.38, [[2.2, 2.7, 0.95], [0.8, 0.6, 0.2], [0, 0.2, 1]]),
}
const HEAP = pose(0.5, 0, 0.62, 0.95, [[0.75, 0.3, 0.9], [-0.3, 0, 1], DOWN])
const SUNK = pose(0.85, -5.4, 0.45, 0.5, [[0.7, 1.3, 1], [-0.3, 0.8, 0.4], [0, 0, -1]])

/** 치는 몸짓이 바뀌는 때 (예고가 끝나기까지 남은 초): 다 들어 올린 때, 몸이 넘어가기 시작하는 때, 손이 떨어지기 시작하는 때 */
const TOP = 0.34
const TIP = 0.26
const DROP = 0.2
/** 땅을 짚은 채 버티는 시간 (초) */
const HOLD = { trap: 0.72, rocks: 0.32, stomp: 0.3, slam: 0.28 } as const
/** 바위를 미는 시간 */
const PUSH = 0.18
/** 제 손으로 칠 수 있는 거리 (미터). 더 먼 자리를 칠 때 제 손은 앞을 친다 */
export const REACH = 3.3
/** 다 일어서기까지, 성나서 몸을 여는 시간, 땅으로 꺼지기까지 (초) */
const RISE = 1.6
const RAGED = 0.75
/** 성내며 몸을 활짝 연 것이 보인 때 */
const OPENED = 0.5
const SINK = 1.1
/** 손목이 도는 가장 빠른 빠르기 (라디안/초) */
const WRIST = 18
/** 가장 높이 뛰어오른 뿔 끝이 화면에서 덮는 땅까지의 거리 (미터) */
const SHADE = 10.8
/** 손을 옮겨 딛는 시간과 드는 높이 */
const STEP = 0.42
const HIGH = 0.45
/** 규칙의 자리에서 뒤처질 수 있는 거리 (미터). 기를 모으는 동안 발을 붙이고, 일어나는 동안은 제자리에서 솟았다가 짚은 손 쪽으로 끌려온다 */
const LAG = 0.5
const LAG_RISE = 1.4

/** 쓰러지는 차례 (이긴 뒤의 초): 휘청거리고, 허물어지고, 탈이 땅에 닿고, 얼굴이 하늘을 보고, 금빛이 새고, 다 끝난다 */
export const FALL = { reel: 0.1, drop: 0.34, thud: 0.86, face: 1, gold: 1.15, fly: 1.5, done: 2.3 } as const
/** 쓰러진 것의 밝기 */
const FALLEN = 0.62
/** 탈이 몸 앞으로 떨어지는 거리 (미터) */
const AHEAD = 1.8
/** 뿔과 탈의 끝점들. 한쪽만 적는다 (빚은 자리, models/sage.ts) */
const HORNS: readonly V3[] = [[2.1, 4.17, 0.88], [1.88, 5.37, 0.97], [0.82, 5.65, 0.71], [0.6, 3, -0.1], [0.2, 2.17, 0.95]]
/** 수염의 끝점들 */
const BEARD: readonly V3[] = [[0.16, 0.51, 1.48], [0.51, 1.73, 1.22]]
/** 허물어진 짚과 팔의 끝점들. 한쪽만 적는다: 몸에서 옆, 위, 앞으로 (미터). 풀린 다발은 늘 같은 모양으로 눕는다 (SKIN) */
const HEAPED: readonly V3[] = [[1.38, 1.63, 0.63], [0.65, 0.9, 2.38], [0.12, 0.04, 2.67], [2.51, 0, 2.37], [2.72, 0, 1.84], [2.59, 0.04, -0.26], [2.04, 0.19, -1.73], [1.79, 0.25, -1.95], [0, 0.24, -2.54]]

const ease = (t: number) => smoothstep(0, 1, t)
/** 짧은 쪽으로 도는 각 */
const angle = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))

export type Act = 'none' | 'rise' | 'walk' | 'trap' | 'rocks' | 'stomp' | 'slam' | 'rage' | 'sink' | 'fall'
type Strike = keyof typeof HOLD
const isStrike = (a: Act): a is Strike => a in HOLD

/** 되튀는 값 하나 */
class Spring {
  x = 0
  v = 0
  constructor(private readonly w: number, private readonly z: number) {}
  step(to: number, dt: number) {
    for (let n = Math.ceil(dt * 120), i = 0; i < n; i++) {
      this.v += (this.w * this.w * (to - this.x) - 2 * this.z * this.w * this.v) * (dt / n)
      this.x += this.v * (dt / n)
    }
    return this.x
  }
}

const vec = (v: readonly number[], i = 0) => new THREE.Vector3(v[i]!, v[i + 1]!, v[i + 2]!)
/** 짚고 선 팔이 뻗은 쪽과 그때 팔꿈치가 굽는 쪽 (오른팔). 팔이 다른 데로 뻗으면 둘을 함께 돌린다: 팔꿈치가 홱 뒤집히는 데가 없다 */
const LEAN = new THREE.Vector3(0.3, -0.7, 0.6).normalize()
const BEND = new THREE.Vector3(1, 0.2, -0.2).projectOnPlane(LEAN).normalize()
const flipped = (v: THREE.Vector3, s: number) => new THREE.Vector3(v.x * s, v.y, v.z)
const moved = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z)
/** 세로축 → 옆 → 앞뒤 차례로 돌린 틀 */
const turned = (yaw: number, roll: number, pitch: number) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, roll, 'YZX'))
/** 빚은 자리 from 에 있던 것을 to 로 옮기며 m 으로 돌린다 */
const hinge = (to: THREE.Vector3, m: THREE.Matrix4, from: V3) => moved(to.x, to.y, to.z).multiply(m).multiply(moved(-from[0], -from[1], -from[2]))

/** 어깨를 덮은 짚이 눕는 쪽: 늘어진 쪽과 위팔(arm)이 뻗은 쪽의 가운데다. 둘 다 가슴에서 본 방향이다. 팔이 머리 위로 갈수록 바깥과 앞으로 비켜 눕는다: 그대로 가운데를 고르면 팔이 바로 위를 지날 때 반대쪽으로 홱 넘어간다 */
export function drape(arm: THREE.Vector3, s: 1 | -1) {
  const high = (1 + arm.y) / 2
  return new THREE.Vector3(arm.x + 0.9 * s * high, arm.y - 1, arm.z + 0.6 * high).normalize()
}

/** 땅 위의 자리 (미터) */
interface Spot {
  x: number
  z: number
}
/** 옮겨 딛는 손 */
interface Plant {
  from: THREE.Vector3
  at: THREE.Vector3
  /** 옮기는 중이면 0~1, 짚고 있으면 1 */
  t: number
}

/** 몸짓. 그림은 모른다: 규칙의 상태를 받아 뼈마다의 행렬을 낸다 */
export class Motion {
  readonly bones = Array.from({ length: BONES }, () => new THREE.Matrix4())
  act: Act = 'none'
  /** 지금 몸짓에 들어선 뒤 흐른 시간 */
  t = 0
  /** 그려진 몸이 선 자리와 보는 쪽 */
  readonly root = { x: 0, y: 0, z: 0, yaw: 0 }
  /** 그려진 자세. 손목은 세계의 자리다 */
  drawn: Pose = [...STAND]
  /** 기술의 몸이 맞추는 예고와, 그 예고가 터진 뒤 흐른 시간 */
  aim: Telegraph | null = null
  after = 0
  /** 내리찍는 손 (1 오른손, -1 왼손). 번갈아 쓴다 */
  side: 1 | -1 = -1
  /** 성난 정도 (0~1) */
  rage = 0
  /** 다발이 끌리는 쪽 x · z, 벌어짐, 나부끼는 박자 */
  readonly sway = new THREE.Vector4()
  /** 허물어진 뒤의 시간. 0이면 서 있다 */
  fallen = 0
  /** 방금 땅을 친 것: 손이 짚은 자리와 세기. 그리는 쪽이 읽고 비운다 */
  hits: { x: number; y: number; z: number; k: number }[] = []
  /** 방금 쓴 기술과 그 예고들. 땅을 그리는 쪽이 읽고 비운다 */
  casts: Cast[] = []

  private vel: Pose = STAND.map(() => 0)
  /** 앞 자세에서 넘어오는 어긋남과 그 빠르기, 흐른 시간, 가라앉는 빠르기 */
  private off = { x: STAND.map(() => 0), v: STAND.map(() => 0), t: 0, w: 10 }
  private joined = false
  private quick = 1
  private raged = false
  /** 성났는데 아직 몸을 활짝 열지 못했다: 기술을 쓰는 사이에 성나거나 열다가 다음 기술에 끊기면, 그 기술이 끝난 뒤에 연다 */
  private roar = false
  private readonly known = new WeakSet<Telegraph>()
  /** 땅을 친 손과 짚은 손이 붙어 있는 자리 */
  private pressed: (THREE.Vector3 | null)[] = [null, null]
  private readonly plants: Plant[] = [0, 1].map(() => ({ from: new THREE.Vector3(), at: new THREE.Vector3(), t: 1 }))
  private anchor = { x: 0, z: 0 }
  private speed = 0
  private jolt = new Spring(13, 0.45)
  private joltAt = 9
  private thump = new Spring(16, 0.5)
  private drag = [new Spring(7, 0.5), new Spring(7, 0.5), new Spring(11, 0.35)] as const
  private beard = [new Spring(8, 0.4), new Spring(8, 0.4)] as const
  private clock = 0
  /** 허물어지기 시작한 때의 머리 · 어깨 · 손목과, 탈이 떨어지는 쪽 (보는 쪽에서 튼 각) */
  private wreck: { head: THREE.Vector3; turn: THREE.Quaternion; shoulders: THREE.Vector3[]; wrists: THREE.Vector3[]; to: number } | null = null

  constructor(private readonly ground: Pick<Land, 'at' | 'height'>) {}

  /** 규칙이 dt 초 나아간 뒤의 몸으로 옮긴다. 쓰러지는 것은 세상이 멈춘 동안에도 real 초만큼 나아간다 */
  update(run: Run, events: readonly RunEvent[], dt: number, real = dt) {
    const { boss } = run
    for (const e of events) {
      if (e.type === 'boss') this.wake(run)
      else if (e.type === 'victory' && this.act !== 'none') this.enter('fall', 14)
      else if (e.type === 'revive') this.act = 'none'
      else if (e.type === 'hit' && e.boss) this.hurt()
      else if (e.type === 'enrage') this.roar = true
    }
    if (boss && (this.act === 'none' || this.act === 'fall' || this.act === 'sink')) this.stand(run)
    if (!boss && this.act !== 'none' && this.act !== 'fall' && this.act !== 'sink') this.enter('sink', 10)
    const h = this.act === 'fall' ? real : dt
    if (this.act === 'none' || h <= 0) return
    this.clock += h
    this.t += h * (this.act === 'rise' ? this.quick : 1)
    if (boss) this.watch(run, h)
    this.joltAt += h
    this.jolt.step(0, h)
    this.thump.step(0, h)
    this.drag[2].step(0, h)
    const hero = this.ground.at(run.hero.x, run.hero.y)
    this.pose(hero, h)
    if (this.act === 'fall') this.collapse(hero, h)
    else this.solve(hero, h)
  }

  /** 몸짓을 바꾼다. 지금 그려진 자세에서 w 의 빠르기로 넘어간다 */
  private enter(act: Act, w: number) {
    this.act = act
    this.t = 0
    this.after = 0
    this.off.w = w
    this.joined = false
    this.pressed = [null, null]
    this.anchor = { x: this.root.x, z: this.root.z }
  }

  /** 땅을 뚫고 나온다. 한 번 물러났다가 다시 만나면 서두른다: 1초 뒤에 구르기가 온다 */
  private wake(run: Run) {
    const boss = run.boss!
    this.quick = boss.hp < boss.max * 0.5 ? 1.6 : 1
    this.settle(run)
    this.enter('rise', 10)
    this.drawn = this.rising()
  }
  /** 이미 깨어 있던 것을 그 자리에 세운다 */
  private stand(run: Run) {
    this.settle(run)
    this.enter('walk', 10)
  }
  private settle(run: Run) {
    const { x, z } = this.ground.at(run.boss!.x, run.boss!.y)
    const hero = this.ground.at(run.hero.x, run.hero.y)
    Object.assign(this.root, { x, z, y: this.ground.height(x, z), yaw: Math.atan2(hero.x - x, hero.z - z) })
    this.fallen = this.rage = this.speed = 0
    this.raged = this.roar = false
    this.wreck = null
    this.palms.fill(null)
    this.aim = null
    this.drawn = this.placed(STAND)
    this.vel = STAND.map(() => 0)
    for (const i of [0, 1]) Object.assign(this.plants[i]!, { from: vec(this.drawn, HAND + i * GRIP), at: vec(this.drawn, HAND + i * GRIP), t: 1 })
  }

  private hurt() {
    if (this.joltAt < 0.45) return
    this.joltAt = 0
    this.jolt.v = 9
  }

  /** 새로 나온 예고를 보고 무슨 기술인지 가른다. 앞 기술이 끝나지 않았어도 규칙은 다음 기술로 넘어간다 */
  private watch(run: Run, dt: number) {
    const boss = run.boss!
    const { x, z } = this.ground.at(boss.x, boss.y)
    const fresh = run.teles.filter((t) => !this.known.has(t))
    for (const t of fresh) this.known.add(t)
    // 내리찍기에는 때리는 것의 번호가 적힌다. 곁에 있는 다른 적의 것은 현자의 몸짓이 아니다
    const skill = fresh.filter((t) => t.by === undefined)
    const slam = fresh.find((t) => t.by === boss.id)
    if (skill.length) {
      this.aim = skill.reduce((a, b) => (b.t < a.t ? b : a))
      const kind = boss.castKind === 'd6' ? 'trap' : skill[0]!.r > 40 ? 'stomp' : 'rocks'
      this.casts.push({ skill: kind, teles: skill })
      this.enter(kind, 18)
    } else if (slam) {
      this.aim = slam
      this.side = -this.side as 1 | -1
      this.casts.push({ skill: 'slam', teles: [slam] })
      this.enter('slam', 18)
    }
    if (isStrike(this.act)) {
      const live = run.teles.includes(this.aim!)
      if (!live && this.aim!.t > 0) this.enter('walk', 7)
      else if (!live) {
        if (!this.after && this.act !== 'rocks') this.strike()
        this.after += dt
        if (this.after > HOLD[this.act]) this.enter('walk', 7)
      }
    }
    // 주인공이 달아나 몸이 짚은 손을 지나쳤으면 외치지 않고 따라 걷는다
    if (this.act === 'rise' && (this.t > RISE || (this.t > 1.1 && this.plants.some((q) => this.local(q.at).z < -0.5)))) this.enter('walk', 7)
    if (this.act === 'rage' && this.t > OPENED) this.roar = false
    if (this.act === 'rage' && this.t > RAGED) this.enter('walk', 7)
    if (this.roar && this.act === 'walk') this.enter('rage', 18)

    // 몸은 규칙의 자리를 따라간다. 치는 동안에는 LAG 안에서 버티고 선다
    const goal = { x, z }
    if (isStrike(this.act) || this.act === 'rise') {
      const [dx, dz] = [this.anchor.x - x, this.anchor.z - z]
      const slack = this.act === 'rise' ? lerp(LAG_RISE, LAG, smoothstep(0.6, 1.2, this.t)) : LAG
      const k = Math.min(1, slack / Math.max(1e-6, Math.hypot(dx, dz)))
      goal.x += dx * k
      goal.z += dz * k
    }
    const follow = 1 - Math.exp(-dt * (isStrike(this.act) ? 10 : 7))
    const [mx, mz] = [(goal.x - this.root.x) * follow, (goal.z - this.root.z) * follow]
    this.root.x += mx
    this.root.z += mz
    this.root.y = this.ground.height(this.root.x, this.root.z)
    this.speed += (Math.hypot(mx, mz) / dt - this.speed) * (1 - Math.exp(-dt * 6))
    this.drag[0].step(-(mx / dt) * 0.16, dt)
    this.drag[1].step(-(mz / dt) * 0.16, dt)

    // 치기 전까지는 겨눈 자리를 보고 돈다. 구르기는 제 둘레를 치므로 돌지 않는다
    const hero = this.ground.at(run.hero.x, run.hero.y)
    const see = isStrike(this.act) && this.aim ? this.ground.at(this.aim.x, this.aim.y) : hero
    const locked = this.act === 'stomp' || (isStrike(this.act) && this.act !== 'rocks' && (this.after > 0 || this.aim!.t < DROP))
    if (!locked && Math.hypot(see.x - this.root.x, see.z - this.root.z) > 0.4) {
      const d = angle(this.root.yaw, Math.atan2(see.x - this.root.x, see.z - this.root.z))
      const most = (isStrike(this.act) ? 6 : 2.4) * dt
      this.root.yaw += clamp(d * (1 - Math.exp(-dt * 6)), -most, most)
    }
    this.raged = !!boss.enraged
    this.rage += ((this.raged ? 1 : 0) - this.rage) * (1 - Math.exp(-dt * 6))
  }

  /** 땅을 쳤다: 몸이 눌렸다가 되튀고 짚이 벌어진다 */
  private strike() {
    this.drag[2].v += this.act === 'stomp' ? 26 : 16
    const hands = this.act === 'slam' ? [this.side > 0 ? 0 : 1] : [0, 1]
    const p = this.target(0)
    for (const i of hands) {
      const w = vec(p, HAND + i * GRIP)
      this.hits.push({ x: w.x, y: w.y - PRESS, z: w.z, k: this.act === 'slam' ? 1 : 1.4 })
    }
  }

  // ===== 자세 =====
  /** 몸에서 본 손목을 세계의 자리로 옮긴다. 낮은 손은 그 손이 짚는 땅의 높이를 따른다 */
  private placed(p: Pose): Pose {
    const { root } = this
    const [s, c] = [Math.sin(root.yaw), Math.cos(root.yaw)]
    const out = [...p]
    for (const i of [0, 1]) {
      const k = HAND + i * GRIP
      const [x, y, z] = [i ? -p[k]! : p[k]!, p[k + 1]!, p[k + 2]!]
      const [wx, wz] = [root.x + x * c + z * s, root.z - x * s + z * c]
      out[k] = wx
      out[k + 1] = y + lerp(this.ground.height(wx, wz), root.y, smoothstep(0.7, 1.6, y)) + p[P.lift]!
      out[k + 2] = wz
    }
    return out
  }

  /** 몸에서 본 자리: 오른쪽(+x)으로, 앞으로 얼마나 나가 있나 (미터) */
  private local(at: Spot) {
    const { x, z, yaw } = this.root
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)]
    return { x: (at.x - x) * c - (at.z - z) * s, z: (at.x - x) * s + (at.z - z) * c }
  }
  /** 땅을 친 손과 짚은 손은 몸이 끌려가도 그 자리에 붙어 있다 */
  private pressing(p: Pose): Pose {
    for (const i of [0, 1]) {
      const leans = this.act === 'slam' && i === (this.side > 0 ? 1 : 0) && this.aim!.t < TOP
      const k = HAND + i * GRIP
      if (!this.after && !leans) this.pressed[i] = null
      else if (this.pressed[i]) this.pressed[i]!.toArray(p, k)
      else this.pressed[i] = vec(p, k)
    }
    return p
  }

  /** 지금 몸짓의 자세 (넘어오는 어긋남은 뺀 것) */
  private target(dt: number): Pose {
    switch (this.act) {
      case 'rise':
        return this.rising()
      case 'trap':
        return this.pressing(this.placed(this.blow(TRAP.up, TRAP.down)))
      case 'stomp':
        return this.pressing(this.placed(this.stomping()))
      case 'slam':
        return this.pressing(this.placed(this.slamming()))
      case 'rocks':
        return this.placed(this.throwing())
      case 'rage': {
        const p = between(between(STAND, RAGE.shut, ease(this.t / 0.14)), RAGE.open, ease((this.t - 0.14) / 0.2))
        p[P.eyes] = 1
        p[P.roll] = Math.sin(this.t * 46) * 0.03 * smoothstep(0.2, 0.34, this.t) * smoothstep(0.75, 0.5, this.t)
        return this.placed(p)
      }
      case 'sink': {
        const p = between(STAND, SUNK, ease(this.t / 0.4))
        p[P.lift] = SUNK[P.lift]! * clamp(this.t / SINK) ** 1.8
        return this.placed(p)
      }
      default:
        return this.walking(dt)
    }
  }

  /** 치는 몸짓: 반대로 움찔했다가 들어 올리고, 잠깐 멈췄다가 몸부터 넘어가며 내리친다 */
  private blow(up: Pose, down: Pose): Pose {
    const { total, t } = this.aim!
    const u = this.after ? 0 : Math.max(0, t)
    const past = total - u
    const raise = ease((past - 0.06) / (total - TOP - 0.06))
    const dip = Math.sin(clamp(past / 0.18) * Math.PI)
    const lifted = between(STAND, up, raise)
    lifted[P.bow]! += 0.14 * dip
    lifted[P.squash]! -= 0.08 * dip
    const body = clamp((TIP - u) / 0.22) ** 2
    const hands = clamp(1 - u / DROP) ** 2
    const p = between(lifted, down, body, hands)
    // 손은 곧게 오르내리지 않고 바깥과 앞으로 크게 휜 길을 지난다
    for (const k of [HAND, HAND + GRIP]) {
      if (up[k + 1]! < 1) continue
      p[k]! += 0.4 * Math.sin(raise * Math.PI) * (1 - hands)
      p[k + 2]! += 0.55 * Math.sin(hands * Math.PI)
    }
    p[P.squash]! -= this.after ? 0.05 * Math.exp(-this.after / 0.06) : 0
    p[P.eyes] = this.after ? lerp(1, 0.3 * this.rage, clamp(this.after / 0.3)) : ease(past / 0.3)
    return p
  }

  /** 땅 구르기: 온몸이 떴다가 두 손과 함께 떨어진다 */
  private stomping(): Pose {
    const p = this.blow(STOMP.up, STOMP.down)
    const u = this.after ? 0 : Math.max(0, this.aim!.t)
    p[P.lift] = 0.38 * Math.max(0, 1 - ((u - 0.22) / 0.22) ** 2)
    return p
  }

  /** 내리찍기: 한 손은 땅을 짚고 한 손만 든다. 제 손이 닿는 거리면 예고의 한가운데를 친다 */
  private slamming(): Pose {
    const at = this.ground.at(this.aim!.x, this.aim!.y)
    const far = Math.hypot(at.x - this.root.x, at.z - this.root.z)
    const down = [...SLAM.down]
    down[HAND + 2] = lerp(clamp(far - 0.5, 1.15, 2.75), 1.75, smoothstep(REACH, REACH + 0.5, far))
    const p = this.blow(SLAM.up, down)
    const u = this.after ? 0 : Math.max(0, this.aim!.t)
    const raise = ease((this.aim!.total - u - 0.06) / (this.aim!.total - TOP - 0.06))
    const hit = clamp((TIP - u) / 0.24) ** 2
    p[P.twist] = lerp(0.28 * raise, -0.3, hit) * this.side
    p[P.roll] = lerp(0.12 * raise, -0.12, hit) * this.side
    if (this.side > 0) return p
    return [...p.slice(0, HAND), ...p.slice(HAND + GRIP), ...p.slice(HAND, HAND + GRIP)]
  }

  /** 바위: 두 손으로 땅에서 떠올려 옆으로 벌리고, 바위가 떠나는 때마다 한 손씩 민다 */
  private throwing(): Pose {
    const { total, t } = this.aim!
    const past = this.after ? total + this.after : total - Math.max(0, t)
    const first = total - LOFT
    const p = between(between(STAND, ROCKS.scoop, ease(past / 0.15)), ROCKS.carry, ease((past - 0.15) / (first - 0.15)))
    for (const [i, s] of [1, -1, 1].entries()) {
      const at = past - first - i * 0.25
      const k = ease((at + 0.05) / PUSH) * (1 - ease((at - PUSH + 0.02) / 0.2))
      const j = s > 0 ? HAND : HAND + GRIP
      for (let n = 0; n < GRIP; n++) p[j + n] = lerp(p[j + n]!, ROCKS.throw[j + n]!, k)
      p[P.bow]! += 0.3 * k
      p[P.twist]! -= 0.3 * s * k
    }
    const rest = ease((past - first - 0.5 - PUSH) / 0.25)
    p[P.eyes] = ease(past / 0.2) * (1 - rest)
    return between(p, [...STAND.slice(0, P.eyes), p[P.eyes]!, ...STAND.slice(HAND)], rest)
  }

  /** 땅을 뚫고 짚더미로 솟고, 두 손을 꺼내 앞을 짚고, 몸을 끌어 올린다 */
  private rising(): Pose {
    const { t } = this
    const out = [0, 1].map((i) => clamp((t - 0.28 - i * 0.12) / 0.34))
    const up = ease((t - 0.62) / 0.62)
    const p = between(HEAP, STAND, up)
    p[P.lift] = -1.7 * (1 - ease(t / 0.34))
    p[P.squash]! += 0.1 * Math.sin(up * Math.PI) + 0.05 * Math.sin(clamp((t - 0.62) / 0.7) * Math.PI)
    // 다 일어서면 고개를 젖혀 눈을 켠다
    const call = Math.sin(clamp((t - 1) / 0.6) * Math.PI) ** 2
    p[P.nod]! -= 0.55 * call
    p[P.bow]! -= 0.2 * call
    p[P.eyes] = smoothstep(0.95, 1.15, t) * smoothstep(1.6, 1.4, t)
    for (const i of [0, 1]) {
      const k = HAND + i * GRIP
      const [to] = FLAT(1.45, PRESS, 2.05)
      const e = ease(out[i]!)
      for (let n = 0; n < 3; n++) p[k + n] = lerp(HEAP[k + n]!, to[n]!, e)
      p[k + 1]! += 0.9 * Math.sin(out[i]! * Math.PI)
      for (let n = 3; n < GRIP; n++) p[k + n] = lerp(HEAP[k + n]!, FLAT(0, 0, 0).flat()[n]!, e)
    }
    const q = this.placed(p)
    // 짚은 손은 땅에 붙어 있고 몸이 손 쪽으로 끌려온다
    for (const i of [0, 1]) {
      const plant = this.plants[i]!
      const k = HAND + i * GRIP
      if (out[i]! < 1) plant.at.set(q[k]!, q[k + 1]!, q[k + 2]!)
      else if (plant.t > 0) {
        plant.t = 0
        this.hits.push({ x: plant.at.x, y: plant.at.y - PRESS, z: plant.at.z, k: 0.7 })
        this.thump.v += 1.4
      }
      if (out[i]! >= 1) plant.at.toArray(q, k)
      else plant.t = 1
    }
    return q
  }

  /** 걷기: 두 손을 번갈아 앞으로 옮겨 짚으며 몸을 끌고 간다 */
  private walking(dt: number): Pose {
    const { root } = this
    const [s, c] = [Math.sin(root.yaw), Math.cos(root.yaw)]
    const p = [...STAND]
    const first = !this.joined
    for (const i of [0, 1]) {
      const plant = this.plants[i]!
      const other = this.plants[1 - i]!
      const side = i ? -1 : 1
      const k = HAND + i * GRIP
      if (first) {
        // 앞 몸짓이 끝난 자리에서 손을 옮긴다. 왼손은 조금 늦게 뗀다
        plant.from.set(this.drawn[k]!, this.drawn[k + 1]!, this.drawn[k + 2]!)
        plant.at.copy(plant.from)
        plant.t = i ? -0.35 : 0
      }
      const { x: aside, z: ahead } = this.local(plant.at)
      if (plant.t >= 1 && other.t > 0.7 && (ahead < 0.35 || ahead > 2.1 || aside * side < 0.6 || aside * side > 1.95)) {
        plant.from.copy(plant.at)
        plant.t = 0
      }
      if (plant.t < 1) {
        plant.t = Math.min(1, plant.t + dt / STEP)
        const [x, z] = [side * 1.28, Math.min(1.95, 1.2 + this.speed * 0.45)]
        const [wx, wz] = [root.x + x * c + z * s, root.z - x * s + z * c]
        const to = new THREE.Vector3(wx, this.ground.height(wx, wz) + STAND[HAND + 1]!, wz)
        plant.at.lerpVectors(plant.from, to, ease(plant.t))
        const air = Math.sin(clamp(plant.t) * Math.PI)
        plant.at.y += HIGH * air
        // 내딛는 손 쪽 어깨가 들리며 앞으로 나간다
        p[P.roll]! += 0.09 * side * air
        p[P.twist]! -= 0.18 * side * air
        p[P.bow]! += 0.05 * air
        if (plant.t === 1 && this.act === 'walk') {
          this.thump.v += 1.1
          this.hits.push({ x: wx, y: to.y - STAND[HAND + 1]!, z: wz, k: 0.45 })
        }
      }
      plant.at.toArray(p, k)
    }
    p[P.bow]! += 0.06 * Math.min(1, this.speed)
    p[P.eyes] = 0.5 * this.rage
    return p
  }

  /** 자세를 그린다: 앞 몸짓에서 넘어오는 어긋남을 천천히 덜고, 숨 · 움찔 · 고갯짓을 얹는다 */
  private pose(hero: Spot, dt: number) {
    if (this.act === 'fall') return
    const want = this.target(dt)
    const { off } = this
    if (!this.joined) {
      this.joined = true
      off.t = 0
      want.forEach((v, i) => {
        off.x[i] = this.drawn[i]! - v
        off.v[i] = this.vel[i]!
      })
    }
    off.t += dt
    const fade = Math.exp(-off.w * off.t)
    const next = want.map((v, i) => v + (off.x[i]! + (off.v[i]! + off.w * off.x[i]!) * off.t) * fade)
    this.vel = next.map((v, i) => (v - this.drawn[i]!) / dt)
    this.drawn = next

    if (this.act === 'sink' && this.t > SINK) this.act = 'none'
    // 고개는 주인공을 따라간다
    const to = clamp(angle(this.root.yaw + next[P.twist]!, Math.atan2(hero.x - this.root.x, hero.z - this.root.z)), -0.6, 0.6)
    this.look += (to - this.look) * (1 - Math.exp(-dt * 6))
  }
  private look = 0

  /** 맞고 움찔하는 정도. 치기 바로 앞에서는 흔들리지 않는다 */
  private get flinch() {
    const calm = isStrike(this.act) ? (this.after ? 0.4 : smoothstep(DROP, 0.4, this.aim!.t)) : 1
    return this.jolt.x * calm
  }

  // ===== 뼈 =====
  private solve(hero: Spot, dt: number) {
    const { root, bones, drawn: p } = this
    const flinch = this.flinch
    const breath = Math.sin(this.clock * 1.9)
    const squash = Math.max(0.3, p[P.squash]! * (1 + 0.012 * breath) - 0.05 * this.thump.x)
    const wide = squash ** -0.5
    const away = Math.atan2(root.x - hero.x, root.z - hero.z)
    const base = moved(root.x + Math.sin(away) * 0.1 * flinch, root.y + p[P.lift]!, root.z + Math.cos(away) * 0.1 * flinch).multiply(turned(root.yaw, 0, 0))
    const size = new THREE.Matrix4().makeScale(wide, squash, wide)
    bones[BONE.skirt]!.copy(base).multiply(size)
    const bow = p[P.bow]! + 0.1 * this.rage + 0.012 * breath - 0.2 * flinch + 0.05 * this.thump.x
    const [wx, wy, wz] = JOINT.waist
    const torso = bones[BONE.waist]!.copy(base).multiply(moved(wx, wy * squash, wz)).multiply(turned(p[P.twist]!, p[P.roll]!, bow)).multiply(size).multiply(moved(-wx, -wy, -wz))
    const yaw = root.yaw + p[P.twist]! + this.look
    const neck = vec(JOINT.neck).applyMatrix4(torso)
    const head = bones[BONE.head]!.copy(hinge(neck, turned(yaw, p[P.roll]! * 0.5, p[P.nod]! - 0.25 * flinch), JOINT.neck))
    this.hang(head, yaw, dt)
    for (const s of [1, -1] as const) this.arm(s, vec(JOINT.shoulder(s)).applyMatrix4(torso), p, torso, dt)
    const [dx, dz, open] = this.drag
    this.sway.set(clamp(dx.x, -0.5, 0.5), clamp(dz.x, -0.5, 0.5), clamp(open.x, -0.35, 0.9), this.clock * 2.6)
  }

  /** 수염: 턱에서 늘어져 조금 늦게 따라간다. 턱이 낮으면 땅에 닿지 않게 앞으로 눕는다 */
  private hang(head: THREE.Matrix4, yaw: number, dt: number) {
    const chin = vec(JOINT.chin).applyMatrix4(head)
    const was = this.chin ?? chin
    this.chin = chin
    const [vx, vz] = dt > 0 ? [(chin.x - was.x) / dt, (chin.z - was.z) / dt] : [0, 0]
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)]
    const [ahead, aside] = [clamp(vx * s + vz * c, -6, 6), clamp(vx * c - vz * s, -6, 6)]
    const lean = this.beard[0].step(-ahead * 0.09, dt)
    const tilt = this.beard[1].step(-aside * 0.09, dt)
    this.lie += (this.low(chin) - this.lie) * (1 - Math.exp(-dt * 14))
    this.bones[BONE.beard]!.copy(hinge(chin, turned(yaw, clamp(tilt, -0.5, 0.5), -Math.max(clamp(lean, -0.4, 0.7), this.lie)), JOINT.chin))
  }
  /** 턱이 거기 있으면 수염이 땅에 닿지 않게 누울 각 */
  private low(chin: THREE.Vector3) {
    return Math.acos(clamp((chin.y - this.root.y - 0.12) / 1.55, -0.1, 1))
  }
  private chin: THREE.Vector3 | null = null
  private lie = 0

  /** 손의 회전. 새로 일어나면 비운다 */
  private readonly palms: (THREE.Quaternion | null)[] = [null, null]

  /** 두 마디 팔: 어깨에서 손목까지 뻗는다. 팔꿈치는 바깥으로 굽고, 모자라면 조금 늘어난다. flat 은 땅에 누운 정도 */
  private arm(s: 1 | -1, shoulder: THREE.Vector3, p: Pose, torso: THREE.Matrix4, dt: number, flat = 0) {
    const { bones, root } = this
    const i = s > 0 ? 0 : 1
    const k = HAND + i * GRIP
    const wrist = vec(p, k)
    const face = turned(root.yaw, 0, 0)
    const axis = wrist.clone().sub(shoulder)
    const most = (ARM.upper + ARM.fore) * 1.15
    const far = Math.min(most, axis.length())
    axis.normalize()
    wrist.copy(shoulder).addScaledVector(axis, far)
    const half = Math.max(ARM.upper, far / 2 + 0.002)
    const pole = flipped(BEND, s).applyMatrix4(face).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(flipped(LEAN, s).applyMatrix4(face), axis))
    pole.lerp(new THREE.Vector3(s, 0, 0.1).applyMatrix4(face), flat).projectOnPlane(axis).normalize()
    const elbow = shoulder.clone().addScaledVector(axis, far / 2).addScaledVector(pole, Math.sqrt(half * half - (far * far) / 4))
    const [sx, sy, sz] = JOINT.shoulder(s)
    const bone = (from: THREE.Vector3, to: THREE.Vector3, at: V3) => {
      const y = from.clone().sub(to).normalize()
      const x = pole.clone().addScaledVector(y, -pole.dot(y)).normalize().multiplyScalar(s)
      const m = new THREE.Matrix4().makeBasis(x, y.clone().multiplyScalar(half / ARM.upper), x.clone().cross(y))
      return hinge(from, m, at)
    }
    bones[BONE.upper + i]!.copy(bone(shoulder, elbow, [sx, sy, sz]))
    bones[BONE.fore + i]!.copy(bone(elbow, wrist, [sx, sy - ARM.upper, sz]))
    const side = (at: number) => new THREE.Vector3(p[at]! * s, p[at + 1]!, p[at + 2]!).applyMatrix4(face)
    const y = side(k + 3).normalize().negate()
    const z = side(k + 6).negate()
    z.addScaledVector(y, -z.dot(y)).normalize()
    // 손바닥이 보는 쪽이 반대로 바뀌는 몸짓에서도 손목은 돌아서 간다
    const to = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z))
    const palm = (this.palms[i] = this.palms[i]?.rotateTowards(to, WRIST * dt) ?? to)
    bones[BONE.hand + i]!.copy(hinge(wrist, new THREE.Matrix4().makeRotationFromQuaternion(palm), [sx, sy - ARM.upper - ARM.fore, sz]))
    const chest = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(torso))
    const lie = drape(elbow.clone().sub(shoulder).normalize().applyQuaternion(chest.clone().invert()), s)
    chest.multiply(new THREE.Quaternion().setFromUnitVectors(vec(DOWN), lie))
    bones[BONE.shoulder + i]!.copy(hinge(shoulder, new THREE.Matrix4().makeRotationFromQuaternion(chest), [sx, sy, sz]))
  }

  // ===== 쓰러짐 =====
  /** 탈이 떨어질 쪽을 고른다. 화면에서 주인공과 머리 뒤에 뜬 책은 뒤쪽 땅을 4.4미터까지 가리므로, 거기 묻히지 않는 가장 가까운 쪽이다. 되도록 오라의 빛 밖까지 비킨다 */
  private clear(hero: Spot) {
    const { x, z, yaw } = this.root
    for (const aside of [2, 1.6])
      for (let a = 0; a < 1.3; a += 0.1)
        for (const to of [a, -a]) {
          const [dx, dz] = [x + Math.sin(yaw + to) * AHEAD - hero.x, z + Math.cos(yaw + to) * AHEAD - hero.z]
          if (Math.abs(dx) > aside || dz < -4.4 || dz > 1.1) return to
        }
    return 0
  }
  /** 몸에서 옆 x, 앞 z 의 땅에서 y 만큼 위 */
  private spot(x: number, y: number, z: number) {
    const { root } = this
    const v = new THREE.Vector3(x, 0, z).applyMatrix4(turned(root.yaw, 0, 0))
    v.x += root.x
    v.z += root.z
    v.y = this.ground.height(v.x, v.z) + y
    return v
  }
  /** to 쪽으로 떨어진 탈이 놓이는 자리 (spot 에 넣는 값) */
  private skull(to: number): V3 {
    return [Math.sin(to) * AHEAD, 0.62, Math.cos(to) * AHEAD]
  }
  /** 떨어진 탈이 over 만큼 구른 방향. 구르면서 얼굴이 화면 쪽으로 돈다: 옆을 보고 쓰러져도 탈인 것이 보인다 */
  private rolled(to: number, over: number) {
    const lay = this.root.yaw + to
    return turned(lay + clamp(angle(lay, clamp(angle(0, lay), -0.6, 0.6)), -1.2, 1.2) * over, 0.16, lerp(0.75, -1.02, over))
  }
  /** 다 누운 몸의 끝점들. 이긴 바로 그 걸음부터 안다: 카메라가 몸이 눕기 전에 그리로 간다 (last.ts) */
  lies(hero: Spot): { x: number; y: number; z: number }[] {
    const { x, y, z, yaw } = this.root
    const to = this.wreck?.to ?? this.clear(hero)
    const head = hinge(this.spot(...this.skull(to)), this.rolled(to, 1), SKULL)
    const chin = vec(JOINT.chin).applyMatrix4(head)
    const beard = hinge(chin, turned(yaw + to, 0, -this.low(chin)), JOINT.chin)
    const heap = moved(x, y, z).multiply(turned(yaw, 0, 0))
    const both = (list: readonly V3[], to: THREE.Matrix4) => [1, -1].flatMap((s) => list.map(([x, y, z]) => vec([x * s, y, z]).applyMatrix4(to)))
    return [...both(HEAPED, heap), ...both(HORNS, head), ...both(BEARD, beard)]
  }
  /** 이겼다: 뒤로 휘청거리다 묶인 데가 풀려 허물어진다. 탈은 앞으로 떨어져 하늘을 보고 눕는다 */
  private collapse(hero: Spot, dt: number) {
    const { bones, root, t: a } = this
    const p = this.drawn
    p[P.eyes] = a < 0.05 ? 1 : a < 0.08 ? 0.15 : a < 0.13 ? 0.8 : 0
    this.rage = Math.max(0, this.rage - dt * 6)
    if (a < FALL.drop) {
      // 그 자리에 잠깐 굳었다가 뒤로 젖혀진다. 이미 숙인 몸은 그만큼 덜 젖혀진다
      const back = ease((a - FALL.reel) / (FALL.drop - FALL.reel))
      const [bow, nod] = [p[P.bow]!, p[P.nod]!]
      p[P.bow] = lerp(bow, bow * 0.5 - 0.22, back)
      p[P.nod] = nod - 0.25 * back
      this.solve(hero, dt)
      p[P.bow] = bow
      p[P.nod] = nod
      return
    }
    const w = (this.wreck ??= {
      head: vec(SKULL).applyMatrix4(bones[BONE.head]!),
      turn: new THREE.Quaternion().setFromRotationMatrix(bones[BONE.head]!),
      shoulders: [1, -1].map((s) => vec(JOINT.shoulder(s)).applyMatrix4(bones[BONE.waist]!)),
      wrists: [0, 1].map((i) => vec(p, HAND + i * GRIP)),
      to: this.clear(hero),
    })
    this.fallen = a - FALL.drop
    const k = clamp((a - FALL.drop) / (FALL.thud - FALL.drop)) ** 2
    const over = ease((a - FALL.face) / 0.35)
    const bounce = a > FALL.thud ? 0.07 * Math.max(0, Math.sin((a - FALL.thud) * 22)) * Math.exp(-(a - FALL.thud) * 9) : 0
    const head = w.head.clone().lerp(this.spot(...this.skull(w.to)), k)
    head.y += bounce + 0.12 * Math.sin(over * Math.PI)
    const lying = new THREE.Quaternion().setFromRotationMatrix(this.rolled(w.to, over))
    bones[BONE.head]!.copy(hinge(head, new THREE.Matrix4().makeRotationFromQuaternion(w.turn.clone().slerp(lying, k)), SKULL))
    this.hang(bones[BONE.head]!, root.yaw + lerp(this.look + p[P.twist]!, w.to, k), dt)
    const q = [...p]
    for (const [i, s] of ([1, -1] as const).entries()) {
      const n = HAND + i * GRIP
      const wrist = w.wrists[i]!.clone().lerp(this.spot(s * 2.1, 0.14 + bounce * 0.5, 1.85), k)
      wrist.toArray(q, n)
      const lie = [0.75, -0.08, 0.6, 0, -1, 0]
      lie.forEach((v, j) => (q[n + 3 + j] = lerp(p[n + 3 + j]!, v, k)))
      this.arm(s, w.shoulders[i]!.clone().lerp(this.spot(s * 0.72, 0.26, 0.55), k), q, bones[BONE.waist]!, dt, k)
    }
  }
}

// ===== 그리기 =====
/** 점 셰이더에 끼우는 셈: 뼈 둘을 섞어 옮기고, 다발의 늘어진 끝을 흔들고, 쓰러지면 다발을 제자리에서 떨어뜨려 바깥으로 눕힌다 */
const SKIN = /* glsl */ `
  mat4 B = uBones[int(bone.x + .5)] * (1. - bone.z) + uBones[int(bone.y + .5)] * bone.z; mat3 R0 = mat3(B);
  vec3 q2 = vec3(dot(R0[0], R0[0]), dot(R0[1], R0[1]), dot(R0[2], R0[2]));
  vec3 away = mat3(uBones[0]) * vec3(normalize(piece.xz + 1e-3), 0.).xzy;
  if (uFall <= 0. || piece.w == 0.) {
    p = (B * vec4(p, 1.)).xyz; n = R0 * (n / q2);
    float l = bone.w * bone.w, flap = .035 * sin(atan(piece.x, piece.z) * 5. + uSway.w);
    p.xz += (uSway.xy + away.xz * (uSway.z * .35 + flap)) * l; p.y += (length(uSway.xy) * .18 + uSway.z * .25) * l;
  } else if (piece.w < 0.) p = mix((B * vec4(p, 1.)).xyz, (B * vec4(0., .15, 0., 1.)).xyz, smoothstep(0., .18, uFall));
  else {
    float a = fract(piece.w * .618), b = fract(piece.w * .377), y1 = uFloor + .13 + .1 * mat.w + .05 * b;
    vec3 at = (B * vec4(piece.xyz, 1.)).xyz, side = turn(vec3(0., 1., 0.), .9 * (b - .5)) * normalize(away);
    float g = clamp(8. * uFall * uFall / max(.02, at.y - y1), 0., 1.);
    vec3 to = uBones[0][3].xyz + side * (length(piece.xz) * .9 + .15 + .4 * a) + mat3(uBones[0]) * vec3(0., 0., .08 * mat.w);
    at = vec3(mix(at.xz, to.xz, g), mix(at.y, y1, g)).xzy;
    mat3 R = turn(vec3(side.z, 0., -side.x), -1.1 * g) * mat3(R0[0] / sqrt(q2.x), R0[1] / sqrt(q2.y), R0[2] / sqrt(q2.z));
    p = at + R * (p - piece.xyz); p.y = max(p.y, uFloor + .03 + .04 * b); n = R * n;
  }`
/** 눈은 기를 모을 때만 켜지고, 성나면 짚 사이로 속이 비친다. 맞은 정도와 앞뒤 차례는 적의 조각 셈(draw.ts)이 받아 하얗게 밝히고 검은 테를 두른다: 한 몸이 모두 같은 차례라 안쪽에는 테가 서지 않는다 */
const LIT = /* glsl */ `
void main(){
  place();
  vFlash = uWhite; vWho = (floor((60. + (uBones[0][3].z - uMid) * .5) * mix(.15, 1., uInk) * 32.) + .25) / 32.;
  if (dat.z > 2.) { vData.z *= uEyes; vColor *= mix(.004, 1., uEyes); }
  if (piece.w < 0. && uFall <= 0.) {
    // 속불은 아래가 밝고, 밝은 결이 위로 흐른다
    float f = (.3 + .7 * smoothstep(2.4, .3, position.y)) * (.7 + .3 * sin(position.y * 4. - uSway.w * 2. + atan(position.x, position.z) * 3.));
    vColor = mix(vColor, vec3(.02, .52, .44) * f, uRage); vData.z = uRage * 2.2 * f;
  }
}`
/** 주인공을 가린 데를 성기게 뚫는다. 뚫은 둘레는 어둡게 눌러 주인공이 먼저 보인다. 주인공보다 near ~ far 미터 앞에 뜬 것부터 뚫고, 가장 많이 뚫은 데에 thin 만큼 걷고 dark 만큼 남긴다.
 * 구멍 너머에 있는 제 뒤쪽 몸(behind)은 테를 두르지 않는다: 두르면 주인공 곁에 토막 난 검은 줄로 비친다. 알파 1은 주인공의 몸과 같은 값이라 draw.ts 가 테를 긋지 않는다 */
const hole = (near: string, far: string, thin: string, dark: string, behind = 'false') => /* glsl */ `
uniform vec3 uHero, uTorso; uniform vec2 uHole; uniform float uSamples;
void main(){
  paint();
  vec3 r = vWorld - uHero; vec2 q = (mat3(viewMatrix) * r).xy;
  float d = length(vec2(q.x, q.y - clamp(q.y, -.45, .40)));
  float g = uHole.x * smoothstep(uHole.y + .35, uHole.y - .10, d), h = g * smoothstep(${near}, ${far}, dot(r, uView));
  if (h < .01) { if (g > .01 && ${behind}) outColor.a = 1.; return; }
  outColor.rgb *= mix(1., ${dark}, h);
  float a = 1. - ${thin} * h, n = max(uSamples, 1.); vec2 c = mod(floor(gl_FragCoord.xy), 2.);
  float k = floor(a * n + .125 + .5 * abs(c.x - c.y) + .25 * c.y);
  if (k < .5) discard;
  outColor.a = (k + .01) / n;
}`

/** 글에서 한 곳을 찾아 바꾼다. 바탕(draw.ts)의 글이 달라져 자리를 못 찾으면 조용히 어긋나지 않고 멈춘다 */
function swap(text: string, from: string, to: string) {
  if (text.split(from).length !== 2) throw new Error(`현자의 셰이더를 끼울 자리가 없다: ${from}`)
  return text.replace(from, () => to)
}
/** 적의 재질에서 현자의 것 넷을 만든다: 보통 몸, 주인공이 비치는 몸, 그림자, 주인공이 비치는 바위 */
export function skins(src: THREE.ShaderMaterial, own: Record<string, THREE.IUniform>) {
  let vertexShader = swap(src.vertexShader, 'attribute vec3 col; attribute vec4 dat, mat, tint;', `attribute vec3 col; attribute vec4 dat, mat, tint, piece, bone; uniform mat4 uBones[${BONES}]; uniform float uFall, uFloor, uEyes, uRage, uWhite, uInk, uMid; uniform vec4 uSway; varying float vFlash, vWho;`)
  vertexShader = swap(vertexShader, 'vec3 p = position, n = normal;', `vec3 p = position, n = normal;${SKIN}`)
  // 점은 적의 바람과 흩어짐(FOE)이 아니라 뼈로 움직인다. 조각은 적의 것 그대로다
  vertexShader = `#undef FOE\n${swap(vertexShader, 'void main(){', 'void place(){')}${LIT}`
  const make = (fragmentShader: string, more: Partial<THREE.ShaderMaterialParameters> = {}) =>
    new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, defines: src.defines, uniforms: { ...src.uniforms, ...own }, ...more })
  const paint = swap(src.fragmentShader, 'void main(){', 'void paint(){')
  return {
    solid: make(src.fragmentShader),
    // 뒤쪽 몸은 화면에서 몸통에 겹친 데만 친다. 몸통 밖으로 나온 뿔과 손은 주인공 곁에 있어도 테를 두른다
    glass: make(paint + hole('1.2', '2.2', '.92', '.30', 'length((mat3(viewMatrix) * (vWorld - uTorso)).xy / vec2(1.7, 1.8)) < 1.'), { alphaToCoverage: true }),
    // 바위는 현자가 어디 있든 주인공 앞을 지나므로 늘 뚫는다. 몸에 겹친 데만 좁게, 다 걷지 않고 뚫는다: 머리 위로 떨어지는 것이 보여야 한다
    veil: make(paint + hole('.2', '.8', '.70', '.55'), { alphaToCoverage: true, vertexShader: src.vertexShader, uniforms: { ...src.uniforms, ...own, uHole: { value: new THREE.Vector2(1, 0.45) } } }),
    depth: make('layout(location = 0) out highp vec4 o; void main(){ o = vec4(1.); }'),
  }
}

/** 모델이 오기 전에 자리를 맡아 두는 빈 것 */
const BLANK: Baked = { pos: new Float32Array(9), nor: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), col: new Float32Array(9), dat: new Float32Array(12), mat: new Float32Array(12), piece: new Float32Array(12), idx: new Uint32Array([0, 1, 2]) }

/** 그려진 주인공이 선 자리 (미터) */
interface Body {
  x: number
  y: number
  z: number
}
interface Puff {
  x: number
  y: number
  z: number
  vx: number
  vz: number
  t: number
  life: number
  size: number
}

/** 현자를 빚는 일꾼의 답을 이만큼(ms) 기다린다. 답이 없으면 거두고 다시 부른다. 짧으면 느린 기기가 다 빚기 전에 거듭 끊긴다 */
export const PATIENCE = 60000

/** 미리 그려 보는 차례: 점들만 올리고, 그림자, 몸, 주인공이 비치는 몸, 날아오는 바위, 땅의 나머지. 처음 그리는 셈은 하나에 0.1초까지 걸려서, 한 장에 하나씩만 그린다 */
const TRIAL = ['points', 'shadow', 'solid', 'glass', 'rock', 'ground'] as const
export type Trial = (typeof TRIAL)[number]
/** 이번 장에 그리지 않는 것에 물리는 재질. 한 점으로 줄여도 제 재질을 물리면 그 셈을 기다린다. 이것을 물려도 점들은 올라간다 */
const NOTHING = new THREE.Material()
NOTHING.visible = false

export class Sage {
  readonly motion: Motion
  /** 기술이 땅에서 벌이는 일 */
  readonly roots: Roots
  private readonly batch: Batch
  /** 발치의 그늘. 땅의 예고보다 먼저 그린다 */
  private readonly under = new Marks(true, 8, 2.1)
  private readonly u = {
    uBones: { value: [] as THREE.Matrix4[] }, uFall: { value: 0 }, uFloor: { value: 0 }, uEyes: { value: 0 }, uRage: { value: 0 }, uWhite: { value: 0 }, uInk: { value: 0 }, uSway: { value: new THREE.Vector4() },
    uHero: { value: new THREE.Vector3() }, uTorso: { value: new THREE.Vector3() }, uHole: { value: new THREE.Vector2(0, 0.95) }, uSamples: { value: 0 },
  }
  private cast = 0
  /** 다 빚었나. 그 앞에는 몸짓만 돌고 그리지 않는다 */
  private ready = false
  /** 제 재질을 입었나 */
  private dressed = false
  /** 받은 모델 가운데 보이지 않게 미리 그려 볼 것들과, 이번 장에 그려 보는 것: 처음 나타나는 장이 멎지 않는다 */
  private trials: Trial[] = []
  private trial?: Trial
  /** 일꾼의 답을 기다릴 시간 (ms). 답이 없을 때마다 두 배가 된다 */
  private patience = PATIENCE
  private flash = 0
  private hole = 0
  /** 앞 장을 그린 뒤 흐른 시간 */
  private since = 0
  private puffs: Puff[] = []
  /** 지금까지 낸 먼지의 수: 고르게 흩어지게 센다 */
  private puffed = 0

  constructor(
    private readonly painter: Painter,
    private readonly land: Land,
    private readonly coarse = 1,
  ) {
    this.motion = new Motion(land)
    this.roots = new Roots(painter, land)
    this.u.uBones.value = this.motion.bones
    this.batch = painter.batch(BLANK, 'foe', 1, true)
    this.batch.mesh.setMatrixAt(0, new THREE.Matrix4())
    painter.add(this.under.mesh)
    // 모델이 오기 전에는 그리지 않는다. 그냥 두면 빈 묶음도 장마다 그리려 들어, 제 재질을 입힌 장(dress)에서 그 셰이더가 다 옮겨질 때까지 화면이 멎는다
    this.batch.send()
    this.under.send()
  }

  /** 제 재질을 입는다. 아직 쓰지 않는 것도 painter.warm() 이 함께 옮기게 빈 것에 물려 둔다 */
  private dress() {
    if (this.dressed) return
    this.dressed = true
    const { mesh } = this.batch
    const src = mesh.material as THREE.ShaderMaterial
    const { solid, glass, depth, veil } = skins(src, this.u)
    // painter 는 그림자를 그릴 때와 몸을 그릴 때 재질을 바꿔 끼운다. 그때마다 현자의 것으로 갈음한다
    const own = { shadow: depth, solid, glass }
    let main = true
    Object.defineProperty(mesh, 'material', {
      get: () => {
        const now = main ? (this.hole > 0.01 ? 'glass' : 'solid') : 'shadow'
        return this.trial && this.trial !== now ? NOTHING : own[now]
      },
      set: (m) => {
        main = m === src
        mesh.geometry.drawRange.count = main ? Infinity : this.cast
      },
    })
    mesh.onBeforeRender = (r) => {
      this.u.uSamples.value = r.getRenderTarget()?.samples ?? 0
    }
    this.roots.dress(veil)
    for (const m of [glass, depth]) {
      const none = new THREE.InstancedMesh(mesh.geometry, m, 1)
      none.visible = false
      this.painter.add(none)
    }
  }

  /** 모델을 뒤에서 빚어 들인다. 다른 것을 다 빚은 뒤에 부른다. 재질도 이때 옮긴다: 하나에 0.2초가 넘어, 시작할 때 함께 옮기면 첫 판이 그만큼 늦게 열린다 */
  async load() {
    const worker = new Worker(new URL('./models/sage.ts', import.meta.url), { type: 'module', name: 'sage' })
    let late: ReturnType<typeof setTimeout> | undefined
    const kit = await new Promise<SageKit>((ok, no) => {
      // 파일이 오다 말거나 기기가 말없이 거둔 일꾼은 오류도 내지 않는다
      late = setTimeout(() => {
        no(new Error(`현자를 빚는 일꾼이 ${this.patience / 1000}초 동안 답이 없다`))
        this.patience *= 2
      }, this.patience)
      worker.onmessage = (e: MessageEvent<SageKit>) => ok(e.data)
      worker.onerror = (e) => no(new Error(`현자를 빚지 못했다: ${e.message}`))
      worker.postMessage(this.coarse)
    }).finally(() => {
      clearTimeout(late)
      worker.terminate()
    })
    this.dress()
    await this.painter.warm()
    this.join(kit)
  }
  join({ sage: model, ground }: SageKit) {
    this.dress()
    const { mesh, tint } = this.batch
    const g = Painter.geometry(model)
    g.setAttribute('bone', new THREE.BufferAttribute(model.bone, 4))
    g.setAttribute('tint', tint)
    mesh.geometry = g
    this.cast = model.cast
    this.roots.join(ground)
    this.ready = true
    this.trials = [...TRIAL]
  }

  /** 이긴 뒤 다 쓰러질 때까지. 그동안 창이나 어둠이 덮지 않게 미루라고 알린다 */
  get falling() {
    return this.motion.act === 'fall' && this.motion.t < FALL.done
  }

  /** dt 는 규칙의 시간, real 은 창이 떠서 세상이 멈춘 동안에도 흐르는 시간이다. events 는 보일 때가 된 사건(Feel.shown)이다: 베인 티는 날이 닿은 때에 난다 */
  update(run: Run, events: readonly RunEvent[], dt: number, real = dt) {
    const { motion } = this
    this.since += real
    const before = motion.act === 'fall' ? motion.t : 0
    motion.update(run, events, dt, real)
    this.roots.update(run, motion.casts.splice(0), motion.act === 'fall' ? real : dt, motion.root)
    this.flash = events.some((e) => e.type === 'hit' && e.boss) ? 1 : Math.max(0, this.flash - real / 0.14)
    for (const p of this.puffs) {
      p.t += real
      p.x += p.vx * real
      p.z += p.vz * real
      p.vx *= Math.exp(-3 * real)
      p.vz *= Math.exp(-3 * real)
    }
    this.puffs = this.puffs.filter((p) => p.t < p.life)
    for (const h of this.roots.hits.splice(0)) this.dust(h.x, h.y, h.z, Math.round(4.2 * h.r), 0.55 * h.r, 0.4 + 0.55 * h.r)
    for (const h of motion.hits.splice(0)) this.dust(h.x, h.y, h.z, Math.round(5 * h.k) + 2, 0.5 * h.k, 1.5 * h.k)
    if (motion.act === 'rise' && motion.t < 0.4 && dt > 0) this.dust(motion.root.x, motion.root.y, motion.root.z, 1, 1.3, 1.2)
    if (motion.act === 'fall' && before < FALL.thud && motion.t >= FALL.thud) this.dust(motion.root.x, motion.root.y, motion.root.z, 16, 1.2, 2.6)
  }

  /** 낮게 퍼지는 흙먼지 */
  private dust(x: number, y: number, z: number, n: number, r: number, v: number) {
    for (let i = 0; i < n && this.puffs.length < 48; i++) {
      const a = this.puffed * 2.4
      const k = 0.7 + ((this.puffed++ * 0.618) % 1) * 0.6
      this.puffs.push({ x: x + Math.cos(a) * r, y: y + 0.12, z: z + Math.sin(a) * r, vx: Math.cos(a) * v * k, vz: Math.sin(a) * v * k, t: 0, life: 0.55 * k + 0.2, size: 0.34 * k + 0.2 * r })
    }
  }

  draw(to: Lights, run: Run, body?: Body) {
    this.batch.count = 0
    if (this.ready) {
      // 앞 장에 그려 보느라 뚫은 구멍은 남기지 않는다: 바로 다음 장에 깨어나기도 한다
      if (this.trial) this.hole = 0
      if (this.motion.act !== 'none') this.trials = []
      this.trial = this.trials.shift()
      this.roots.draw(to, this.trial)
      if (this.motion.act !== 'none') this.stand(to, run, body)
      else if (this.trial) this.prime(this.trial)
      for (const p of this.puffs) {
        const a = 1 - p.t / p.life
        const r = p.size * (1.6 - 0.6 * a)
        to.air.add({ x: p.x, y: p.y + 0.25 * (1 - a), z: p.z, w: r, h: r * 0.7, shape: [SHAPE.glow, 1.4, r, 0], hue: [0.13, 0.135, 0.14], alpha: 0.6 * a * a, near: 0.3 })
      }
    }
    // 아무것도 넣지 않은 장에도 보낸다: 그래야 앞 장의 몸과 그늘이 걷힌다
    this.batch.send()
    this.under.send()
    this.since = 0
  }

  /** 보이지 않게 한 점으로 줄여 그린다: 점들과 셈이 그래픽 카드에 올라간다 */
  private prime(trial: Trial) {
    if (trial === 'glass') this.hole = 1
    // 나머지는 roots.ts 가 그린다
    if (trial === 'rock' || trial === 'ground') return
    this.batch.next()
    for (const b of this.motion.bones) b.makeScale(0, 0, 0)
    this.batch.tint.array.set([1, 1, 1, 0.4])
  }

  private stand(to: Lights, run: Run, body?: Body) {
    const { batch, u } = this
    const { root, act, t } = this.motion
    batch.next()
    u.uFall.value = this.motion.fallen
    u.uFloor.value = root.y
    u.uEyes.value = clamp(this.motion.drawn[P.eyes]!)
    u.uRage.value = this.motion.rage
    u.uSway.value.copy(this.motion.sway)
    const dim = act === 'fall' ? lerp(1, FALLEN, smoothstep(0.9, FALL.done, t)) : 1
    // 맞을 때마다 큰 몸이 다 하얘지면 화면이 깜박이고, 쉬지 않고 맞으면 내내 잿빛이다: 작은 적의 3분의 1만 밝히고 바로 거둔다
    u.uWhite.value = 0.32 * this.flash ** 3
    // 검은 테는 몸이 다 모인 동안만 두른다: 땅에서 막 솟는 조각마다 서지 않고, 쓰러져 짚이 가라앉으면 걷힌다
    u.uInk.value = act === 'rise' ? smoothstep(0.08, 0.3, t) : act === 'sink' ? 1 - ease(t / SINK) : act === 'fall' ? smoothstep(FALL.fly, FALL.thud, t) : 1
    batch.tint.array.set([0.88 * dim, 0.9 * dim, 0.94 * dim, 0.4])
    this.see(run, body)
    const flat = act === 'fall' ? 1 + 0.35 * ease((t - FALL.drop) / 0.5) : act === 'sink' ? 1 - ease(t / SINK) : act === 'rise' ? ease(t / 0.34) : 1
    this.under.add({ x: root.x, y: root.y + 0.03, z: root.z + 0.35, w: 2 * flat, h: 1.9 * flat, shape: [SHAPE.shade, 0, 0, 0], hue: [0, 0, 0], alpha: 0.7 * Math.min(1, flat), near: 0.05 })
    if (act === 'fall') this.gold(to, run, body)
  }

  /** 주인공이 현자의 뒤(화면 위쪽)에 서면 구멍을 연다: 비스듬히 내려다보는 화면이라 뿔 끝은 SHADE 미터 뒤에 선 발까지 가린다. 곁에 예고가 있으면 피할 자리까지 넓게 연다 */
  private see(run: Run, body?: Body) {
    const { root } = this.motion
    const over = body && body.z < root.z && body.z > root.z - SHADE && Math.abs(body.x - root.x) < 2.8
    this.hole += ((over ? 1 : 0) - this.hole) * (1 - Math.exp(-10 * this.since))
    if (!body) return
    const { uHero, uHole, uTorso } = this.u
    uHero.value.set(body.x, body.y + 1.05, body.z)
    if (this.hole < 0.01) return
    uTorso.value.set(root.x, root.y + 1.4, root.z)
    const close = run.teles.some((t) => {
      const at = this.land.at(t.x, t.y)
      return Math.hypot(at.x - body.x, at.z - body.z) < 2.1 + t.r * 0.052
    })
    uHole.value.set(this.hole, uHole.value.y + ((close ? 1.35 : 0.95) - uHole.value.y) * (1 - Math.exp(-7.5 * this.since)))
  }

  /** 빈속에서 금빛이 새고, 알갱이가 솟았다가 유물로 날아든다. 유물을 이미 주웠으면 주인공에게 간다 */
  private gold(to: Lights, run: Run, body?: Body) {
    const { root, t } = this.motion
    if (t < FALL.gold || t > FALL.done + 0.4) return
    const lit = smoothstep(FALL.gold, FALL.gold + 0.3, t) * smoothstep(FALL.done, FALL.fly + 0.2, t)
    to.ground.add({ x: root.x, y: root.y + 0.3, z: root.z, w: 1.5, h: 1.5, shape: [SHAPE.glow, 1.6, 1.5, 0], hue: GOLD, alpha: 0.7 * lit, near: 1 })
    for (const [i, alpha] of [0.42, 0.3, 0.18, 0.09].entries()) {
      const r = 0.66 - 0.07 * i
      to.air.add({ x: root.x, y: root.y + 0.35 + 0.55 * i * lit, z: root.z, w: r, h: r, shape: [SHAPE.glow, 1.2, r, 0], hue: GOLD, alpha: alpha * lit, near: 1 })
    }
    const gem = run.gems.find((g) => g.relic === 'guardian')
    const at = gem ? this.land.at(gem.x, gem.y) : body
    if (!at) return
    const high = gem ? 0.5 : 1.1
    for (let i = 0; i < 18; i++) {
      const [a, own] = [i * 2.4, (i * 0.618) % 1]
      const start = FALL.gold + 0.1 + own * 0.35
      const up = clamp((t - start) / (FALL.fly - start + 0.15 + own * 0.2))
      const go = clamp((t - FALL.fly - own * 0.35) / 0.45) ** 2
      if (up <= 0 || go >= 1) continue
      const r = 0.35 + 0.75 * own
      const x = lerp(root.x + Math.cos(a) * r * up, at.x, go)
      const z = lerp(root.z + Math.sin(a) * r * up, at.z, go)
      const y = root.y + lerp(0.3 + (0.7 + 0.9 * own) * ease(up), high, go)
      const s = 0.1 + 0.05 * own
      to.air.add({ x, y, z, w: s, h: s, shape: [SHAPE.orb, s, 0, 0], hue: GOLD, alpha: smoothstep(0, 0.2, up) * smoothstep(1, 0.8, go), near: 1.4 })
    }
  }
}
