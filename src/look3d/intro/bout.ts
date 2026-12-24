import { BEAR_TIME, HERO_BODY, M } from '../../game/bear'
import type { Run, RunEvent } from '../../game/run'
import { REACHED } from '../feel'
import { METER } from '../land'
import { PALE } from '../marks'
import { lerp } from '../models/clay'
import type { Acting } from './acting'
import { bearCues, type Beast } from './beast'
import type { Cast } from './film'
import { EARTH, type Dirt } from './dirt'
import { fightEye, type Eye } from './script'
import type { Score } from './sound'

/** 곰과의 싸움을 그린다: 대본이 아니라 규칙의 상태(run.bear)를 보고 곰과 주인공을 연기시킨다. 규칙이 dt 초 나아간 뒤마다 부른다 */

/** 조작이 넘어온 뒤 카메라가 싸움 카메라로 옮겨 가는 시간 (초) */
const TURNS = 0.8

export class Bout {
  private t = 0
  /** 쓰러진 뒤 흐른 시간 */
  private gone = 0
  /** 마지막 주먹이 닿을 때까지 남은 시간. 닿으면 무너진다 */
  private fall = Infinity
  /** 맞은 티를 낼 때까지 남은 시간: 팔이 닿는 때에 맞춘다 (feel.ts) */
  private due: number[] = []
  private brace = 0
  private guard: number
  private up = 0
  /** 내려칠 원 (미터)과, 카메라가 그것까지 담은 정도 */
  private readonly zone = { x: 0, z: 0, r: 0, k: 0 }
  private eye: Eye

  /** from 은 대본이 마지막으로 보던 자리, guard 는 그때 주먹을 든 정도 */
  constructor(
    private readonly cast: Pick<Cast, 'bear' | 'land'>,
    private readonly beast: Beast,
    private readonly acting: Acting,
    private readonly dirt: Dirt,
    private readonly from: Eye,
    private readonly score: Score,
    guard = 1,
  ) {
    this.eye = from
    this.guard = guard
  }

  /** hero.update 앞에서 부른다 */
  step(run: Run, events: readonly RunEvent[], dt: number) {
    this.t += dt
    const { cast, beast, dirt, acting } = this
    const { bear } = cast
    const hero = cast.land.at(run.hero.x, run.hero.y)
    this.score.ear = hero
    for (const e of events) {
      if (e.type === 'hit') this.due.push(REACHED)
      else if (e.type === 'slam') {
        const at = cast.land.at(e.x, e.y)
        beast.struck(at.x, at.z)
      } else if (e.type === 'kill' && e.kind === 'bear') this.fall = REACHED
    }
    this.due = this.due.map((d) => d - dt)
    if (this.due.some((d) => d <= 0)) beast.hit()
    this.due = this.due.filter((d) => d > 0)

    const mind = run.bear?.mind
    // 치켜든 앞발을 내리치기 직전에 숨이 끊긴다
    this.score.breath = mind?.phase === 'aim' ? Math.min(1, Math.max(0.01, mind.since / BEAR_TIME.aim)) : 0
    const ease = 1 - Math.exp(-dt * 12)
    if (mind) {
      const at = cast.land.at(mind.body.x, mind.body.y)
      // 내리치며 몸이 나가거나 물러날 때는 발을 떼지 않는다
      const cues = bearCues(mind.phase, mind.since)
      beast.move(at.x, at.z, Math.PI / 2 - mind.body.face, dt, mind.phase !== 'strike' && mind.phase !== 'stuck' && mind.phase !== 'aim')
      beast.act(cues, this.t)
      bear.shown = true
      bear.lit = 1
      this.up += (cues.rear - this.up) * (1 - Math.exp(-dt * 5))
      // 밀리는 동안에는 곰을 보고 버티고, 제 발로 걸으면 풀린다
      const walks = Math.hypot(run.move.x, run.move.y) > 0.1
      const held = !walks && mind.phase === 'shove' && mind.nearest(run.hero).gap < HERO_BODY + 0.15 * M
      this.brace += ((held ? 1 : 0) - this.brace) * ease
      this.guard += ((!walks && mind.phase === 'growl' ? 1 : 0) - this.guard) * ease
      acting.face = walks ? null : Math.atan2(at.x - hero.x, at.z - hero.z)
      if (held && Math.floor((this.t - dt) * 14) !== Math.floor(this.t * 14)) dirt.puff(hero.x, hero.z + 0.1, 3, EARTH, 1.3, 0.24, 0.9)
    } else {
      this.brace *= 1 - ease
      this.guard *= 1 - ease
      this.up *= Math.exp(-dt * 5)
      acting.face = null
      this.fall -= dt
      if (this.fall <= 0) {
        if (!this.gone) {
          this.score.call('spill')
          dirt.shake(1.1)
          dirt.puff(bear.x, bear.z, 34, EARTH, 3.6, 0.4, 1.6)
          dirt.rings.push({ x: bear.x, z: bear.z, t: 0, life: 0.7, r: 4.2, wide: 0.2, hue: PALE })
        }
        this.gone += dt
        bear.gone = this.gone
        bear.shown = this.gone < 6.7
      }
    }
    acting.set({ brace: this.brace, guard: this.guard })
    const tele = run.teles[0]
    if (tele) Object.assign(this.zone, cast.land.at(tele.x, tele.y), { r: tele.r * METER })
    this.zone.k += ((tele ? 1 : 0) - this.zone.k) * (1 - Math.exp(-dt * 5))
  }

  /** 이번 장의 카메라. 넘어온 순간에는 대본이 보던 자리에서 시작한다 */
  look(run: Run, aspect: number, dt: number): Eye {
    const { bear, land } = this.cast
    const goal = fightEye(land.at(run.hero.x, run.hero.y), bear, this.up, aspect, this.zone)
    const k = Math.min(1, this.t / TURNS)
    const soft = k * k * (3 - 2 * k)
    const follow = 1 - Math.exp(-dt * 6)
    const mix = (a: number, b: number) => (k < 1 ? lerp(a, b, soft) : b)
    const to = { x: mix(this.from.x, goal.x), z: mix(this.from.z, goal.z), wide: mix(this.from.wide, goal.wide) }
    const near = (a: number, b: number) => (k < 1 ? b : lerp(a, b, follow))
    this.eye = { x: near(this.eye.x, to.x), z: near(this.eye.z, to.z), wide: near(this.eye.wide, to.wide) }
    return this.eye
  }
}
