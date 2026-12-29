import { RISE_RULE } from '../data/fist'
import { FISTS } from '../data/horde'
import type { Core } from './fist-cue'
import { regionOf } from './map'
import { March } from './march'
import type { Foe, Run } from './run'

/**
 * 마지막 조각을 가슴에 박고 홀로 걸어오는 큰 몬스터 (#304). 부르는 쪽(한 판의 흐름)이 걸음마다 run.step 뒤에서 step 을 부른다: 앞에서 부르면 bigDown 이 kill 보다 한 걸음 늦다.
 * 몸도 치는 법도 정예의 것 그대로고 체력만 다르다: 몸이 1.7배로 보이는 것은 그림이다. 큰 몬스터가 와 있는 동안 떼와 잎을 멈추는 것도 부르는 쪽의 일이다.
 * 화면 밖에서 나서는 자리는 데모의 못 넘는 선(run.blows.barred) 너머일 수 있다: 몬스터는 그 선을 걸어서 넘는다.
 */

/** 놓친 뒤 다시 오기까지 (초). 토르의 정예와 같다 */
const WAIT = 1.5
/** 길을 다시 세는 사이 (초). 설 자리가 없었을 때 다시 찾는 사이이기도 하다 */
const AGAIN = 0.4

export class Titan {
  /** 와 있는 동안만 */
  foe: Foe | null = null
  private core: Core | null = null
  private wait = 0
  private stale = 0
  private hp = 1
  /** 주인공이 마지막으로 걷던 가로 쪽: 되도록 이쪽에서 온다 */
  private east = 1
  private readonly way: March

  constructor(private readonly run: Run) {
    this.way = new March(run)
  }

  /** 남은 체력의 몫. 와 있을 때도, 오기를 기다리는 동안에도 같은 뜻이다: 쓰러졌다 일어나 이어 싸울 때 call 에 이것을 넣는다. 쓰러뜨린 뒤에는 뜻이 없다 */
  get share(): number {
    return this.hp
  }
  /** 오기까지 남은 초. 부르지 않았거나 이미 와 있으면 null. 다 셌는데 주인공이 성소 안이거나 쓰러져 있거나 설 자리가 없으면 0에 머문다 */
  get left(): number | null {
    return this.core && !this.foe ? Math.max(0, this.wait) : null
  }

  /** 그 조각을 박고 오게 한다. hp 는 남은 체력의 몫: 쓰러졌다 일어나 이어 싸울 때 넣는다 */
  call(core: Core, hp = 1) {
    this.clear()
    this.core = core
    this.hp = hp
    this.wait = RISE_RULE.come
  }

  /** 없던 일로 한다. 와 있던 몸은 말없이 거둔다 */
  clear() {
    if (this.foe) this.foe.hp = 0
    this.foe = this.core = null
    this.stale = 0
  }

  step(dt: number) {
    const { core, foe, run, way } = this
    const h = run.hero
    if (h.moving && Math.abs(run.move.x) > 0.3) this.east = Math.sign(run.move.x)
    if (!core) return
    if (foe) {
      if (foe.hp > 0) this.hp = foe.hp / foe.max
      const near = Math.hypot(foe.x - h.x, foe.y - h.y) < way.lost
      if (near && foe.hp > 0 && run.foes.includes(foe)) {
        if ((this.stale -= dt) <= 0) this.survey(foe)
        way.walk(foe, dt, true)
        return
      }
      if (near && foe.hp <= 0) {
        this.tell('bigDown', foe)
        this.clear()
        return
      }
      // 멀어졌거나, 새 목숨이 땅을 비웠다. 규칙이 멀다고 거둔 몸은 체력이 0이라, 마지막에 본 몫으로 다시 온다
      this.tell('bigGone', foe)
      foe.hp = this.stale = 0
      this.foe = null
      this.wait = WAIT
      return
    }
    // 쓰러져 있는 동안과 성소 안에서는 세지도 나서지도 않는다
    if (run.down > 0 || run.safeAt(h.x, h.y) || (this.wait -= dt) > 1e-9 || (this.stale -= dt) > 0) return
    this.survey(null)
    const at = way.spot(this.east)
    if (at) this.come(core, ...at)
  }

  private come(core: Core, x: number, y: number) {
    const { run } = this
    const f = run.addFoe('elite', x, y, Math.max(1, regionOf(x)), run.progress(x), 0)
    f.max *= RISE_RULE.big / FISTS.elite!
    f.hp = f.max * this.hp
    f.aggro = true
    f.core = core
    this.foe = f
    this.tell('bigCome', f)
  }
  private survey(who: Foe | null) {
    this.stale = AGAIN
    this.way.survey(who)
  }
  private tell(type: 'bigCome' | 'bigGone' | 'bigDown', { id, x, y }: Foe) {
    this.run.events.push({ type, id, x, y })
  }
}
