import { lerp, smoothstep, type V3 } from '../models/clay'
import type { Mover } from '../moves'
import type { Pose } from '../rig'

/** 주인공의 몸짓에 덧입히는 연기: 살피기, 놀라기, 주먹 들기, 버티기, 책을 받기. 얼마나 섞을지는 부르는 쪽(대본이나 규칙의 상태)이 정한다 */

const both = (at: V3, elbow: V3, twist = 0, bend = 0) => [1, -1].map((s) => ({ at: [s * at[0], at[1], at[2]], elbow: [s * elbow[0], elbow[1], elbow[2]], twist: s * twist, bend, touch: [0, 0, 0], hold: 0 })) as Pose['hands']
type Part = Pick<Pose, 'hip' | 'chest' | 'head' | 'hands'>
/** 놀라 튀어 오른다: 두 손이 가슴 앞으로 오므라들고 몸이 젖혀진다 */
const START: Part = { hip: [-0.1, 0, 0], chest: [-0.16, 0, 0], head: [0.04, 0, 0], hands: both([0.17, 1.44, 0.36], [1, -0.35, -0.1], -0.9, 0.4) }
/** 두 팔을 조금 벌리고 조심스레 살핀다 */
const WARY: Part = { hip: [0.02, 0, 0], chest: [-0.02, 0, 0], head: [-0.3, 0, 0], hands: both([0.46, 1.02, 0.24], [0.8, -0.4, -0.5]) }
/** 두 팔로 버티며 밀린다 */
const BRACE: Part = { hip: [-0.34, 0, 0], chest: [-0.2, 0, 0], head: [0.2, 0, 0], hands: both([0.22, 1.5, 0.52], [0.8, -0.8, 0], -1, 0.8) }
/** 두 손을 책 쪽으로 뻗는다 */
const REACH: Part = { hip: [0.05, 0, 0], chest: [0.06, 0, 0], head: [-0.2, 0, 0], hands: both([0.27, 1.42, 0.5], [0.5, -0.8, -0.2], -1.1, 0.2) }

/** 저마다 얼마나 섞나 (0~1). look 은 고개를 돌린 쪽과 숙인 정도 */
export interface Cues {
  wary: number
  look: readonly [turn: number, tilt: number] | null
  start: number
  guard: number
  brace: number
  /** 책이 등에 붙는 무게에 휘청한다 */
  reel: number
  reach: number
}
const NONE: Cues = { wary: 0, look: null, start: 0, guard: 0, brace: 0, reel: 0, reach: 0 }

/** t 가 from 에서 켜져 to 에서 꺼진다. 켜지는 데 a 초, 꺼지는 데 b 초 */
export const during = (t: number, from: number, a: number, to: number, b: number) => smoothstep(from, from + a, t) * (1 - smoothstep(to, to + b, t))

interface Own {
  stance: (dt: number) => Pose
  turn: (dt: number) => void
  rule: { vx: number; vz: number }
  yawTo: number
}

export class Acting {
  cues: Cues = NONE
  /** 정해 둔, 주인공이 볼 쪽. 밀리거나 뒷걸음칠 때도 여기를 본다. null 이면 걷는 쪽을 본다 */
  face: number | null = null
  private readonly own: Own

  constructor(mover: Mover) {
    const own = (this.own = mover as unknown as Own)
    const [stance, turn] = [own.stance.bind(mover), own.turn.bind(mover)]
    own.stance = (dt) => this.act(stance(dt))
    own.turn = (dt) => {
      const { rule } = own
      const keep = { vx: rule.vx, vz: rule.vz }
      if (this.face !== null) {
        own.yawTo = this.face
        rule.vx = rule.vz = 0
      }
      turn(dt)
      Object.assign(rule, keep)
    }
  }
  /** 덧입힌 것을 모두 걷는다: 몸짓은 데모의 것 그대로 남는다 */
  release() {
    // 객체에 덮어쓴 것을 지우면 클래스에 있던 것이 다시 나온다
    delete (this.own as Partial<Own>).stance
    delete (this.own as Partial<Own>).turn
  }
  set(cues: Partial<Cues>) {
    this.cues = { ...NONE, ...cues }
  }

  private act(p: Pose): Pose {
    const { wary, look, start, guard, brace, reel, reach } = this.cues
    const mixin = (to: Part, k: number) => {
      if (k <= 0) return
      const go = (a: V3, b: V3) => a.map((v, i) => lerp(v, b[i]!, k)) as V3
      p.hip = go(p.hip, to.hip)
      p.chest = go(p.chest, to.chest)
      p.head = go(p.head, to.head)
      p.hands = p.hands.map((h, i) => ({ ...h, at: go(h.at, to.hands[i]!.at), elbow: go(h.elbow, to.hands[i]!.elbow), twist: lerp(h.twist, to.hands[i]!.twist, k), bend: lerp(h.bend, to.hands[i]!.bend, k) })) as Pose['hands']
    }
    mixin(WARY, wary)
    if (look) {
      p.head[1] += look[0] * 0.85
      p.chest[1] += look[0] * 0.5
      p.head[0] += look[1]
    }
    mixin(START, start)
    // 몸을 낮추고 주먹을 든다
    if (guard > 0) {
      p.shift[1] -= 0.08 * guard
      p.hands = p.hands.map((h, i) => ({ ...h, at: h.at.map((v, j) => lerp(v, [(i ? -1 : 1) * 0.24, 1.36, 0.36][j]!, guard)) as V3, elbow: h.elbow.map((v, j) => lerp(v, [(i ? -1 : 1) * 0.6, -0.9, 0][j]!, guard)) as V3 })) as Pose['hands']
    }
    mixin(BRACE, brace)
    p.hip[0] += 0.34 * reel
    p.chest[0] += 0.22 * reel
    p.shift[1] -= 0.12 * reel
    mixin(REACH, reach)
    return p
  }
}
