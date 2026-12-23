import type { ThorRelicId } from '../data/classes'
import type { Pack } from '../game/map'
import type { Run, RunEvent } from '../game/run'

export interface Goal {
  text: string
  x: number
  y: number
  /** 아직 얻을 유물이 남았나 */
  relic: boolean
  /** 그쪽을 화살표로 가리키나: 숲의 끝에 닿으면 더 갈 데가 없으므로 끈다 */
  arrow: boolean
}

/** 수호자의 터 가운데에서 이만큼 안으로는 들어가지 못한다. 규칙은 127.5 안에 들어서야 수호자를 깨운다 */
export const LAIR_STOP = 215
/** 숲의 끝에 닿았다고 치는 거리 */
export const LAIR_NEAR = LAIR_STOP + 30

/** 토르의 유물을 고른 뒤 걸음으로 벼락을 이만큼은 불러 보고서 끝난다: 터 바로 앞에서 고르면 한 번도 못 불러 보고 끝나기 쉽다 */
export const TRY = 3
const CALL: Record<ThorRelicId, string> = { gloves: '적에게 맞서 벼락을 부른다', chariot: '한 바퀴 돌아 벼락을 부른다', hook: '붙었다 달아나 벼락을 부른다' }

/** 다음에 갈 곳: 떨어진 유물, 토르의 유물을 삼키고 찾아온 정예, 유물을 삼킨 가까운 정예, 토르의 유물이 올 때까지 쓰러뜨릴 적, 벼락을 불러 볼 적, 다 했으면 수호자의 터 앞 */
export class Guide {
  /** 이번 목숨에 쓰러뜨린 정예 무리 */
  private readonly done = new Set<number>()
  private readonly packOf = new Map<number, number>()
  private relics?: Pack[]
  /** 이번 목숨에 걸음으로 부른 벼락의 수 */
  calls = 0
  /** 토르의 유물을 삼킨 정예를 쓰러뜨렸다: 고르는 창이 곧 뜬다 */
  private won = false

  constructor(private readonly region: number) {}

  update(run: Run, events: readonly RunEvent[]) {
    for (const e of events) {
      if (e.type === 'revive') {
        this.done.clear()
        this.packOf.clear()
        this.calls = 0
        this.won = false
      } else if (e.type === 'thorCall') this.calls++
      else if (e.type === 'bearer') this.won = e.state === 'down'
      else if (e.type === 'thorRelic') this.won = false
      else if (e.type === 'kill' && this.packOf.has(e.id)) this.done.add(this.packOf.get(e.id)!)
    }
    for (const f of run.foes) if (f.relic && f.pack) this.packOf.set(f.id, f.pack)
  }

  goal(run: Run): Goal {
    const h = run.hero
    const nearest = <T extends { x: number; y: number }>(list: readonly T[]) => list.reduce<T | undefined>((a, b) => (!a || Math.hypot(b.x - h.x, b.y - h.y) < Math.hypot(a.x - h.x, a.y - h.y) ? b : a), undefined)
    const fallen = nearest(run.gems.filter((g) => g.relic))
    if (fallen) return { text: '떨어진 유물을 줍는다', x: fallen.x, y: fallen.y, relic: true, arrow: true }
    const bearer = run.thor?.bearer
    if (bearer) return { text: '토르의 유물을 삼킨 짚탈을 쓰러뜨린다', x: bearer.x, y: bearer.y, relic: true, arrow: true }
    if (this.won) return { text: '토르의 유물을 고른다', x: h.x, y: h.y, relic: true, arrow: false }
    this.relics ??= run.map.packs.filter((p) => p.region === this.region && p.relic)
    const next = nearest(this.relics.filter((p) => !this.done.has(p.id)))
    if (next) {
      // 깨어난 정예는 돌아다닌다: 무리의 자리가 아니라 그 적을 가리킨다
      const up = run.foes.find((f) => f.relic && f.pack === next.id && f.hp > 0)
      return { text: '유물을 삼킨 짚탈을 쓰러뜨린다', x: up?.x ?? next.x, y: up?.y ?? next.y, relic: true, arrow: true }
    }
    const lair = run.map.lairs[this.region - 1]!
    const arrow = Math.hypot(h.x - lair.x, h.y - lair.y) > LAIR_NEAR
    const foe = nearest(run.foes.filter((f) => f.hp > 0)) ?? lair
    const mine = run.thor?.relic
    if (mine && this.calls < TRY) return { text: `${CALL[mine]} ${this.calls}/${TRY}`, x: foe.x, y: foe.y, relic: false, arrow }
    if (run.hasClass('thor') && run.thor && !mine) {
      const left = run.thor.left()
      return { text: left ? `짚탈 ${left}마리 더 잡으면 토르의 유물이 온다` : '토르의 유물을 삼킨 짚탈이 온다', x: foe.x, y: foe.y, relic: true, arrow }
    }
    return { text: arrow ? '숲의 끝, 수호자의 터로 간다' : '숲의 끝에 닿았다', x: lair.x, y: lair.y, relic: false, arrow }
  }
}
