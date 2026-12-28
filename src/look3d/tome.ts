import { clamp, lerp, smoothstep, type V3 } from './models/clay'
import type { Loft } from './pack'
import { add, apply, blend, cross, euler, EXTRAS, flip, spin, Spring, times, unit, type M3, type Rigid, type Root } from './rig'

/**
 * 토르인 동안 등에서 떠올라 펼쳐져 있는 책. 등에 있을 때는 책의 뼈 넷이 모두 등의 고리를 따르므로 덮은 책 그대로다.
 * 자리는 몸이 선 자리에서 화면의 방향(오른쪽 +x, 보는 이 쪽 +z)으로 셈하고, 뼈로 낼 때 몸의 방향으로 돌린다. 길이는 모델의 것이다.
 */

/** 등에서 떠 있는 자리까지, 떠 있는 자리에서 등까지 가는 데 걸리는 시간 (초). 뒤의 값은 머리를 넘어갈 때 */
const LEAVE = [0.6, 0.72] as const
const RETURN = [0.5, 0.62] as const
/** 떠오르다가 이만큼(시간의 몫) 왔을 때 펼쳐지기 시작한다 */
const SPREAD_AT = [0.36, 0.42] as const
/** 가는 길에 솟는 높이 */
const ARC = [0.3, 1.35] as const
/** 낱장이 제가 누운 쪽의 책장에서 떠 있는 틈 */
const PROUD = 0.024
/** 펼쳐지는 참에 낱장이 잇달아 넘어간다: 한 장마다 걸리는 시간. 뒤로 갈수록 느려진다 (초) */
const RIFFLE = [0.1, 0.1, 0.11, 0.14, 0.2, 0.3]
const RIFFLED = 0.1 + RIFFLE.reduce((a, b) => a + b)
/** 신이 된 책은 넷만 넘긴다: 세상이 선 동안 두 문양이 켜진 채 머문다 */
const QUICK = [0.1, 0.1, 0.14, 0.22]
const QUICKED = 0.1 + QUICK.reduce((a, b) => a + b)
/** 유물을 고르면 한 장을 더 넘기는 시간 (초) */
const LEAF_OVER = 0.45
/** 카메라가 내려다보는 각(draw.ts 의 35도)의 코사인과 사인: 화면의 높이는 y 의 FLAT 배에서 z 의 DEEP 배를 뺀 것이다 */
const FLAT = Math.cos((35 * Math.PI) / 180)
const DEEP = Math.sin((35 * Math.PI) / 180)
/** 책에 가릴 것이 이만큼(모델 길이) 다가오면 미리 옅어진다 */
const WARN = 0.24
/** 떠올라 문양이 켜질 때까지는 옅어지지 않는다 (펼쳐지기 시작한 뒤로, 초) */
const SHOW = RIFFLED + 0.25
/** 신이 된 책은 그만큼 더 있다가 옅어진다: 세상이 다시 돌고 온 화면의 힘이 치는 순간에 옅어지지 않게 */
const LINGER = 0.2

/** 책을 옅어지게 할 만한 것 하나(적, 적의 불): 가운데의 자리, 거기서 옆과 앞뒤로 뻗은 만큼, 땅에서 잰 아래 끝과 위 끝 */
export interface Near {
  x: number
  z: number
  wide: number
  deep: number
  low: number
  high: number
}
/** 책에 알려 주는 것: 떠 있어야 하나, 유물을 골라 그 쪽을 펴야 하나, 곁에 무엇이 있나 */
export interface Cue {
  up: boolean
  turn: boolean
  near: readonly Near[]
}

const yawed = (a: number): M3 => {
  const [c, s] = [Math.cos(a), Math.sin(a)]
  return [c, 0, s, 0, 1, 0, -s, 0, c]
}
const scaled = (m: M3, k: number) => m.map((v) => v * k) as M3
/** from 에서 to 로 짧은 쪽을 돌아 k 만큼 간 방향 */
function swing(from: M3, to: M3, k: number): M3 {
  const d = times(to, flip(from))
  const angle = Math.acos(clamp((d[0] + d[4] + d[8] - 1) / 2, -1, 1))
  if (k >= 1 || angle < 1e-4) return to
  const axis: V3 = [d[7] - d[5], d[2] - d[6], d[3] - d[1]]
  const long = Math.hypot(...axis)
  // 꼭 반 바퀴면 축이 재어지지 않는다: 책등을 축으로 돈다
  const [x, y, z] = long < 1e-4 ? [0, 1, 0] : (axis.map((v) => v / long) as V3)
  const [c, s] = [Math.cos(angle * k), Math.sin(angle * k)]
  const q = 1 - c
  return times([q * x * x + c, q * x * y - s * z, q * x * z + s * y, q * x * y + s * z, q * y * y + c, q * y * z - s * x, q * x * z - s * y, q * y * z + s * x, q * z * z + c], from)
}

export class Tome {
  /** 등에 있다 */
  home = true

  private up = false
  /** 가는 길에서 지난 시간의 몫 (0~1) */
  private way = 1
  /** 책의 가운데와 방향과 크기 */
  private at: V3 = [0, 0, 0]
  private turn: M3 = euler([0, 0, 0])
  private size = 1
  /** 이번 길이 머리를 넘어가는 길인가 (0~1), 그 길에서 솟을 높이와 지금 솟은 만큼 */
  private over = 0
  private arc = 0
  private lift = 0
  private t = 0
  private started = false
  /** 한 짝이 돈 각. 활짝 펼쳐지는 참에 넘쳤다가 돌아온다 */
  private readonly spread = new Spring(2.3, 0.42)
  /** 넘어가는 낱장: 1 오른쪽에 누웠다 ~ -1 왼쪽에 누웠다. 활짝 펼쳐지기 시작한 뒤로 흐른 시간에 따라 넘어간다 */
  private page = 1
  private since = 9
  /** 고른 유물의 쪽으로 넘긴 정도 (0 아직 ~ 1 다 넘겼다) */
  private leaf = 0
  /** 신이 된 책은 두 쪽에 문양이 하나씩 켜진다: 마지막 낱장이 왼쪽에 누운 채 남아 오른쪽 쪽을 덮지 않는다. step 앞에서 적는다 (hero.ts) */
  pair = false
  /** 뒤에 든 것이 비치게 옅어진 정도 (0 그대로 ~ 1 가장 옅다)와, 뒤가 빈 뒤로 흐른 시간 */
  glass = 0
  private clear = 9
  /** 걸음을 늦게 따라온다 */
  private readonly lag = { x: new Spring(1.7, 0.5), y: new Spring(1.7, 0.7), z: new Spring(1.7, 0.6) }
  /** 떠 있는 책의 방향 */
  private readonly facing: M3

  constructor(private readonly loft: Loft) {
    const face = unit(loft.face)
    const side = unit(cross(loft.up, face))
    const up = cross(face, side)
    this.facing = [side[0], up[0], face[0], side[1], up[1], face[1], side[2], up[2], face[2]]
  }

  /** 펼쳐진 정도 (0 덮였다 ~ 1 활짝) */
  get open() {
    return clamp(this.spread.x / this.loft.open)
  }

  /** 떠 있어야 한다 */
  get aloft() {
    return this.up
  }
  /** 낱장이 다 넘어가 두 쪽이 펼쳐져 있다 */
  get ready() {
    return this.up && this.since > (this.pair ? QUICKED : RIFFLED)
  }
  /** 고른 유물의 쪽까지 넘겼다 */
  get turned() {
    return this.up && this.leaf >= 1
  }

  /** seat 등에 있다면 놓일 자리(등의 고리), v 몸의 빠르기. 등에 막 돌아왔으면 true */
  step(seat: Rigid, root: Root, v: { x: number; z: number }, { up, turn, near }: Cue, dt: number): boolean {
    const { loft, spread } = this
    const first = !this.started
    this.started = true
    if (this.home && !up) return false
    this.t += dt
    const goal = this.goal(seat, root, v, up, dt)
    if (up !== this.up) {
      this.up = up
      this.way = 0
      if (this.home) Object.assign(this, this.seated(seat, root), { leaf: 0 })
      else this.at = add(this.at, [0, this.lift, 0])
      this.home = false
      if (up && !first) this.since = -9
      // 등이 보는 이 쪽이면 책은 머리를 넘어간다
      this.over = smoothstep(-0.3, 0.3, Math.max(this.at[2], goal.at[2]))
      // 가다가 되돌아올 때는 이미 솟아 있는 만큼 덜 솟는다
      this.arc = Math.max(0, lerp(...ARC, this.over) - this.lift)
    }
    const { way: was, over } = this
    const [quick, slow] = up ? LEAVE : RETURN
    this.way = first && up ? 1 : Math.min(1, was + dt / lerp(quick, slow, over))
    const [from, to] = [this.ease(was), this.ease(this.way)]
    const k = to >= 1 ? 1 : (to - from) / (1 - from)
    this.at = blend(this.at, goal.at, k)
    this.turn = swing(this.turn, goal.turn, k)
    this.size = lerp(this.size, goal.size, k)
    this.lift = to < 1 ? this.arc * Math.sin(Math.PI * this.way ** 0.8) : 0
    if (first && up) {
      spread.rest(loft.open)
      this.leaf = turn ? 1 : 0
    } else if (!up) spread.rest(spread.x * Math.exp(-dt * 13))
    else {
      const at = lerp(...SPREAD_AT, over)
      if (was <= at && this.way > at) this.since = 0
      spread.step(this.way > at ? loft.open + 0.035 * Math.sin(this.t * 1.7) : 0, dt)
    }
    this.riffle(turn, dt)
    this.veil(near, root, dt)
    if (up || this.way < 1) return false
    this.home = true
    this.glass = 0
    spread.rest()
    return true
  }

  /** 떠날 때는 솟구쳤다가 천천히 자리를 잡고, 돌아올 때는 점점 빨라져 등에 부딪힌다. 머리를 넘어갈 때는 먼저 솟은 다음에 건너간다 */
  private ease(k: number) {
    return this.up ? lerp(1 - (1 - k) ** 2.4, smoothstep(0, 1, k), this.over) : k ** 1.7
  }
  /** 왼쪽에 누운 낱장은 왼쪽 책장과 똑같이 보인다: 거기까지 넘어간 낱장을 다시 오른쪽에서 꺼낸다. 유물을 고르면 마지막 장을 넘겨 그 쪽을 편다 */
  private riffle(turn: boolean, dt: number) {
    this.since += dt
    let t = this.since - 0.1
    this.page = 1
    if (t < 0) return
    for (const long of this.pair ? QUICK : RIFFLE) {
      if (t < long) this.page = 1 - 2 * smoothstep(0, 1, t / long)
      if (t < long) return
      t -= long
    }
    this.leaf = clamp(this.leaf + (turn ? dt : -dt) / LEAF_OVER)
    this.page = this.pair ? -1 : 1 - 2 * smoothstep(0, 1, this.leaf)
  }

  /** 책은 카메라 쪽으로 당겨 그리므로(draw.ts) 화면에서 겹치는 것은 모두 가린다. 그런 것이 있으면 금세 옅어지고, 비면 천천히 돌아온다 */
  private veil(near: readonly Near[], root: Root, dt: number) {
    const { at, turn, size, loft } = this
    const [w, h] = [loft.middle * 2 * Math.sin(this.spread.x) * size, loft.tall * size]
    const [x, y] = [at[0], (at[1] + this.lift) * FLAT - at[2] * DEEP]
    /** 화면에서 책의 반 너비와 반 높이 */
    const wide = Math.abs(turn[0]) * w + Math.abs(turn[1]) * h + WARN
    const high = Math.abs(turn[3] * FLAT - turn[6] * DEEP) * w + Math.abs(turn[4] * FLAT - turn[7] * DEEP) * h + WARN
    const hidden = this.up && this.since > SHOW + (this.pair ? LINGER : 0) && near.some((o) => {
      const z = o.z - root.z
      return Math.abs(o.x - root.x - x) < wide + o.wide && o.low * FLAT - (z + o.deep) * DEEP < y + high && o.high * FLAT - (z - o.deep) * DEEP > y - high
    })
    this.clear = hidden ? 0 : this.clear + dt
    const to = this.clear < 0.2 ? 1 : 0
    this.glass += (to - this.glass) * (1 - Math.exp(-dt * (to ? 20 : 5)))
  }

  /** 등에 앉은 책의 가운데와 방향 */
  private seated(seat: Rigid, root: Root) {
    const { seat: rest, middle } = this.loft
    const turn = times(yawed(root.yaw), times(seat.m, rest.turn))
    const spine = spin(yawed(root.yaw), apply(seat, rest.at))
    return { at: add(spine, spin(turn, [0, 0, middle * rest.size])), turn, size: rest.size }
  }
  private goal(seat: Rigid, root: Root, v: { x: number; z: number }, up: boolean, dt: number) {
    const { loft, lag, t } = this
    if (!up) return this.seated(seat, root)
    // 몸은 걷는 쪽으로 숙이고 책은 뒤로 끌리므로, 그대로 두면 화면 아래로 걸을 때 머리가 책의 아래 끝에 걸리고 위로 걸을 때 책을 가린다. 그만큼 책의 높이를 맞춘다
    const [x, y, z] = [lag.x.step(clamp(-v.x * 0.085, -0.45, 0.45), dt), lag.y.step(clamp(-v.z * 0.05, -0.22, 0.18), dt), lag.z.step(clamp(-v.z * 0.045, -0.24, 0.14), dt)]
    // 떠 있는 책은 느리게 오르내리고, 끌려가는 쪽으로 기울고, 주인이 보는 쪽으로 조금 돌아 있다
    const sway = euler([z * 0.35 + 0.03 * Math.sin(t * 1.3), 0.17 * Math.sin(root.yaw) + 0.05 * Math.sin(t * 0.9), x * 0.45 + 0.025 * Math.sin(t * 1.6 + 1)])
    return { at: add(loft.at, [x, y + 0.05 * Math.sin(t * 2.1), z]), turn: times(sway, this.facing), size: loft.size }
  }

  /** 책의 뼈 넷을 적는다 (등에 있을 때는 solve 가 적은 그대로 둔다) */
  put(bones: Rigid[], root: Root) {
    if (this.home) return
    const { loft, page } = this
    const rest = loft.seat
    const angle = this.spread.x
    const back = yawed(-root.yaw)
    const m = scaled(times(back, this.turn), this.size)
    // 펼칠수록 책등이 가운데로 온다
    const spine = add(spin(back, add(this.at, [0, this.lift, 0])), spin(m, [0, 0, loft.middle * Math.cos(angle)]), -1)
    /** 책의 틀에서 a 만큼 경첩(h)을 돌고 옆으로 off 만큼 뜬 부품의 뼈. 모델은 등에 앉은 채로 빚어져 있으므로 먼저 거기서 떼어 낸다 */
    const bone = (a: number, h: number, off = 0): Rigid => {
      const part = times(m, yawed(a))
      const turn = scaled(times(part, flip(rest.turn)), 1 / rest.size)
      return { m: turn, t: add(add(add(spine, spin(m, [h, 0, 0])), spin(part, [off - h, 0, 0])), spin(turn, rest.at), -1) }
    }
    const parts = [bone(0, 0), bone(-angle, -loft.hinge), bone(angle, loft.hinge), bone(angle * page, loft.hinge * page, -PROUD * page)]
    EXTRAS.forEach((id, i) => (bones[id] = parts[i]!))
  }
}
