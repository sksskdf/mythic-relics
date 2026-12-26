import { BEAR_TIME, type BearPhase } from '../../game/bear'
import { BONE } from '../models/bear'
import { smoothstep } from '../models/clay'
import { FALLS, mixBear, REAR, ROAR, SLAM, STAND, STRIDE, walk, type Bear } from './bear'
import { EARTH, type Dirt } from './dirt'
import type { Score } from './sound'

/** 곰의 연기: 걸음마다 땅을 울리고, 밀고, 일어서고, 내리친다. 얼마나 섞을지는 대본의 시각이나 규칙의 상태가 정한다 */
export interface BearCues {
  roar: number
  /** 머리를 낮추고 밀어붙인다 */
  shove: number
  /** 앞발을 치켜든다. shiver 는 치켜든 채 떠는 정도 */
  rear: number
  shiver: number
  /** 앞발이 땅에 박힌다 */
  slam: number
}
const NONE: BearCues = { roar: 0, shove: 0, rear: 0, shiver: 0, slam: 0 }

/** 일어서는 데 걸리는 시간과, 내리치기에서 앞발이 떨어지는 시간 (초) */
const RISE = 0.75
const DROP = 0.13
/**
 * 규칙의 상태에 든 지 since 초의 몸짓. 규칙이 때리는 순간(strike 의 끝)에 앞발이 땅에 닿는다.
 * 앞 상태에서 이어지는 몸짓은 그 상태가 끝날 때의 값에서 시작하므로, 상태가 바뀌는 순간에 튀지 않는다
 */
export function bearCues(phase: BearPhase, since: number): BearCues {
  const { shove, strike, stuck } = BEAR_TIME
  switch (phase) {
    case 'shove':
      return { ...NONE, shove: smoothstep(0, 0.3, since) * (1 - smoothstep(shove - 0.2, shove, since)) }
    case 'aim':
      return { ...NONE, rear: smoothstep(0, RISE, since), shiver: smoothstep(RISE + 0.05, RISE + 0.55, since) }
    case 'strike':
      return { ...NONE, rear: 1, shiver: 1, slam: smoothstep(strike - DROP, strike, since) }
    case 'stuck':
      // 박힌 채로 버티다가, 끝날 즈음 앞발을 뽑는다
      return { ...NONE, rear: 1 - smoothstep(0, 0.5, since), shiver: 1, slam: 1 - smoothstep(stuck - 0.4, stuck, since) }
    default:
      return NONE
  }
}

export class Beast {
  /** 걷는 정도와, 걸어온 거리 */
  private going = 0
  private run = 0
  /** 맞은 머리가 밀린 정도와 번쩍임 */
  private kick = 0
  private flash = 0

  constructor(
    readonly bear: Bear,
    private readonly dirt: Dirt,
    private readonly score: Score,
  ) {}

  /** 맞았다 */
  hit() {
    this.flash = this.kick = 1
  }
  /** dt 초 동안 (x, z)로 옮긴다. steps 가 거짓이면 미끄러지듯 옮겨져도 발을 떼지 않는다 (내리치며 나갈 때) */
  move(x: number, z: number, yaw: number, dt: number, steps = true) {
    const { bear, dirt } = this
    this.flash = Math.max(0, this.flash - dt * 7)
    this.kick *= Math.exp(-dt * 9)
    const moved = Math.hypot(x - bear.x, z - bear.z)
    const walks = steps && moved > 1e-4
    this.going += ((walks ? 1 : 0) - this.going) * (1 - Math.exp(-dt * 7))
    const before = this.run
    if (walks) this.run += moved
    Object.assign(bear, { x, z, yaw })
    if (!walks) return
    // 앞발이 닿는 때마다 땅이 울린다
    for (const i of [0, 1])
      if (Math.floor(before / STRIDE - FALLS[i]!) !== Math.floor(this.run / STRIDE - FALLS[i]!)) {
        const [fx, , fz] = bear.world(i ? BONE.pawR : BONE.pawL, [i ? -0.86 : 0.86, 0, 1])
        dirt.thump(fx - 0.35, fz, 0.8)
        this.score.call('step', bear)
      }
  }
  /** t 는 숨과 떨림을 세는 시계 */
  act(cues: Partial<BearCues>, t: number) {
    const { roar, shove, rear, shiver, slam } = { ...NONE, ...cues }
    const breathe = 0.03 * Math.sin(t * 2.4)
    let pose = mixBear({ ...STAND, shift: [0, breathe, 0], chest: [breathe * 0.6, 0, 0] }, walk(this.run, this.going), this.going)
    if (roar > 0) pose = mixBear(pose, ROAR, roar)
    pose.head = [pose.head[0] + 0.24 * shove, pose.head[1], pose.head[2]]
    pose.chest = [pose.chest[0] + 0.1 * shove, pose.chest[1], pose.chest[2]]
    if (rear > 0) {
      const tremble = 0.03 * Math.sin(t * 40) * shiver
      pose = mixBear(pose, { ...REAR, head: [REAR.head[0] + tremble, 0, tremble] }, rear)
    }
    if (slam > 0) pose = mixBear(pose, SLAM, slam)
    // 맞을 때마다 머리가 밀린다
    const { kick } = this
    pose.head = [pose.head[0] - 0.12 * kick, pose.head[1] + 0.3 * kick, pose.head[2] + 0.12 * kick]
    this.bear.pose = pose
    this.bear.flash = this.flash
  }
  /** 앞발이 (x, z)에 떨어졌다 */
  struck(x: number, z: number) {
    this.dirt.thump(x, z, 1.25)
    this.dirt.puff(x, z, 26, EARTH, 6, 0.42, 1.3)
    this.score.call('slam')
  }
}
