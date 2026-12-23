import type { ThorRelicId } from '../data/classes'
import type { Pack } from '../game/map'
import type { Run, RunEvent } from '../game/run'

type Spot = { x: number; y: number }

export interface Goal extends Spot {
  text: string
  /** 그쪽을 화살표로 가리키나: 숲의 끝에 닿으면 더 갈 데가 없으므로 끈다 */
  arrow: boolean
}

/** 수호자의 터 가운데에서 이만큼 안으로는 들어가지 못한다. 규칙은 127.5 안에 들어서야 수호자를 깨운다 */
export const LAIR_STOP = 215
/** 숲의 끝에 닿았다고 치는 거리 */
export const LAIR_NEAR = LAIR_STOP + 30

/** 토르의 유물을 고른 뒤 걸음으로 벼락을 이만큼은 불러 보고서 끝난다: 터 바로 앞에서 고르면 한 번도 못 불러 보고 끝나기 쉽다 */
export const TRY = 3
/** 고르고 이만큼 지나면 다 못 불렀어도 숲의 끝으로 보낸다 (초). 화살표만 따라 걷는 사람은 벼락을 한 번도 못 부르기도 한다 */
export const ENOUGH = 45
const CALL: Record<ThorRelicId, string> = { gloves: '적에게 맞서 벼락을 부른다', chariot: '한 바퀴 돌아 벼락을 부른다', hook: '붙었다 달아나 벼락을 부른다' }
const COMING = '토르의 유물을 삼킨 짚탈이 온다'

const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y)
const nearest = <T extends Spot>(from: Spot, list: readonly T[]) => list.reduce<T | undefined>((a, b) => (!a || gap(b, from) < gap(a, from) ? b : a), undefined)
/** 거기까지 곧장 가면 수호자의 터에 막히나 */
function shut(from: Spot, to: Spot, lair: Spot) {
  const [dx, dy] = [to.x - from.x, to.y - from.y]
  const k = Math.min(1, Math.max(0, ((lair.x - from.x) * dx + (lair.y - from.y) * dy) / (dx * dx + dy * dy || 1)))
  return gap({ x: from.x + dx * k, y: from.y + dy * k }, lair) < LAIR_STOP
}

export class Guide {
  /** 이번 목숨에 쓰러뜨린 정예 무리 */
  private readonly done = new Set<number>()
  private readonly packOf = new Map<number, number>()
  private relics?: Pack[]
  /** 이번 목숨에 걸음으로 부른 벼락의 수와, 토르의 유물을 고른 때 (이번 목숨의 시각) */
  calls = 0
  chose = 0
  /** 토르의 유물을 삼킨 정예를 쓰러뜨렸다: 고르는 창이 곧 뜬다 */
  private won = false

  constructor(private readonly region: number) {}

  update(run: Run, events: readonly RunEvent[]) {
    for (const e of events) {
      if (e.type === 'revive') {
        this.done.clear()
        this.packOf.clear()
        this.calls = this.chose = 0
        this.won = false
      } else if (e.type === 'thorCall') this.calls++
      else if (e.type === 'bearer') this.won = e.state === 'down'
      else if (e.type === 'thorRelic') {
        this.won = false
        this.chose = run.lifeT
      }
      else if (e.type === 'kill' && this.packOf.has(e.id)) this.done.add(this.packOf.get(e.id)!)
    }
    for (const f of run.foes) if (f.relic && f.pack) this.packOf.set(f.id, f.pack)
  }

  /** 지금 할 일. 토르의 유물을 고른 뒤에는 벼락을 부르는 것뿐이다: 남은 유물을 챙겨도 끝나지 않는다 */
  goal(run: Run): Goal {
    const mine = run.thor?.relic
    const more = mine ? null : this.more(run)
    if (more) return more
    const { lair, open } = this.edge(run)
    // 터 앞에 와서는 갈 데가 없다: 끝날 때까지 부르는 법을 말한다
    if (mine && this.calls < TRY && (!open || run.lifeT < this.chose + ENOUGH)) {
      const { x, y } = this.foe(run)
      return { text: `${CALL[mine]} ${this.calls}/${TRY}`, x, y, arrow: open }
    }
    return { text: open ? '숲의 끝, 수호자의 터로 간다' : '숲의 끝에 닿았다', x: lair.x, y: lair.y, arrow: open }
  }

  /** 아직 얻을 유물이 있는 곳: 떨어진 유물, 토르의 유물을 삼키고 찾아온 정예, 유물을 삼킨 가까운 정예, 토르의 유물이 올 때까지 쓰러뜨릴 적. 없으면 null */
  more(run: Run): Goal | null {
    const h = run.hero
    const fallen = nearest(h, run.gems.filter((g) => g.relic))
    if (fallen) return { text: '떨어진 유물을 줍는다', x: fallen.x, y: fallen.y, arrow: true }
    const { lair, open } = this.edge(run)
    const bearer = run.thor?.bearer
    if (bearer) {
      // 막힌 자리에 선 사람에게는 터 너머에서 오기도 한다. 그쪽으로는 못 가므로 기다리게 한다
      const wait = !open && shut(h, bearer, lair)
      return { text: wait ? COMING : '토르의 유물을 삼킨 짚탈을 쓰러뜨린다', x: bearer.x, y: bearer.y, arrow: !wait }
    }
    if (this.won) return { text: '토르의 유물을 고른다', x: h.x, y: h.y, arrow: false }
    this.relics ??= run.map.packs.filter((p) => p.region === this.region && p.relic)
    const next = nearest(h, this.relics.filter((p) => !this.done.has(p.id)))
    if (next) {
      // 깨어난 정예는 돌아다닌다: 무리의 자리가 아니라 그 적을 가리킨다
      const up = run.foes.find((f) => f.relic && f.pack === next.id && f.hp > 0)
      return { text: '유물을 삼킨 짚탈을 쓰러뜨린다', x: up?.x ?? next.x, y: up?.y ?? next.y, arrow: true }
    }
    if (!run.hasClass('thor') || !run.thor || run.thor.relic) return null
    const left = run.thor.left()
    const { x, y } = this.foe(run)
    return { text: left ? `짚탈 ${left}마리 더 잡으면 토르의 유물이 온다` : COMING, x, y, arrow: open }
  }

  /** 수호자의 터와, 그 앞의 막힌 자리에 아직 닿지 않았나 */
  private edge(run: Run) {
    const lair = run.map.lairs[this.region - 1]!
    return { lair, open: gap(run.hero, lair) > LAIR_NEAR }
  }
  private foe(run: Run): Spot {
    return nearest(run.hero, run.foes.filter((f) => f.hp > 0)) ?? run.map.lairs[this.region - 1]!
  }
}
